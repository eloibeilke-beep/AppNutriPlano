import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';

// Usa um banco em memória, isolado do banco de demonstração em server/data.
process.env.DB_PATH = ':memory:';
// Nos testes de API o Firestore não deve ser chamado de verdade.
process.env.FIREBASE_SYNC_DISABLED = '1';

let app;
let seedIfEmpty;

beforeAll(async () => {
  ({ seedIfEmpty } = await import('../src/seed.js'));
  await seedIfEmpty();
  ({ default: app } = await import('../src/app.js'));
});

async function login(email, password) {
  const response = await request(app).post('/api/auth/login').send({ email, password });
  expect(response.status).toBe(200);
  return response.body;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

describe('API — autenticação e saúde', () => {
  it('responde ao health check', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ ok: true, service: 'nutriplano-api', database: 'memory' });
  });

  it('faz login do nutricionista e devolve token + papel', async () => {
    const body = await login('nutri@nutriplano.app', 'nutri123');
    expect(body.token).toBeTruthy();
    expect(body.user.role).toBe('nutritionist');
  });

  it('rejeita credenciais inválidas e rotas protegidas sem token', async () => {
    const bad = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nutri@nutriplano.app', password: 'senha-errada' });
    expect(bad.status).toBe(401);

    expect((await request(app).get('/api/clients')).status).toBe(401);
    expect((await request(app).get('/api/me/today')).status).toBe(401);
  });

  it('bloqueia paciente em rotas da equipe', async () => {
    const ana = await login('ana@nutriplano.app', 'cliente123');
    const response = await request(app).get('/api/clients').set(auth(ana.token));
    expect(response.status).toBe(403);
  });
});

describe('API — superadmin e contas de nutricionista', () => {
  const NEW_EMAIL = 'equipe.teste@nutriplano.app';
  const NEW_PASSWORD = 'senhaInicial123';
  let superToken;
  let maria;

  beforeAll(async () => {
    ({ token: superToken } = await login('admin@nutriplano.app', 'admin123'));
  });

  it('faz login do superadmin e restringe a gestão da equipe a ele', async () => {
    const me = await request(app).get('/api/auth/me').set(auth(superToken));
    expect(me.status).toBe(200);
    expect(me.body.user.role).toBe('admin');

    const list = await request(app).get('/api/staff').set(auth(superToken));
    expect(list.status).toBe(200);
    expect(list.body.staff.some((member) => member.email === 'admin@nutriplano.app' && member.role === 'admin')).toBe(true);
    expect(list.body.staff.some((member) => member.email === 'nutri@nutriplano.app' && member.role === 'nutritionist')).toBe(true);
    // Cada conta traz a contagem de pacientes vinculados
    expect(list.body.staff.find((member) => member.email === 'nutri@nutriplano.app').clientsCount).toBe(5);

    expect((await request(app).get('/api/staff')).status).toBe(401);

    const nutri = await login('nutri@nutriplano.app', 'nutri123');
    expect((await request(app).get('/api/staff').set(auth(nutri.token))).status).toBe(403);

    const ana = await login('ana@nutriplano.app', 'cliente123');
    expect((await request(app).get('/api/staff').set(auth(ana.token))).status).toBe(403);
    expect(
      (await request(app).post('/api/staff').set(auth(ana.token)).send({ name: 'X', email: 'x@x.com', password: '123456' })).status,
    ).toBe(403);
  });

  it('superadmin cria uma conta de nutricionista e valida os dados', async () => {
    const created = await request(app)
      .post('/api/staff')
      .set(auth(superToken))
      .send({ name: 'Dra. Teste Equipe', email: 'Equipe.Teste@NutriPlano.app', password: NEW_PASSWORD });
    expect(created.status).toBe(201);
    maria = created.body.staff;
    expect(maria).toMatchObject({
      name: 'Dra. Teste Equipe',
      email: NEW_EMAIL,
      role: 'nutritionist',
      clientsCount: 0,
      activePlansCount: 0,
    });

    const duplicate = await request(app)
      .post('/api/staff')
      .set(auth(superToken))
      .send({ name: 'Outra Pessoa', email: NEW_EMAIL.toUpperCase(), password: 'outrasenha123' });
    expect(duplicate.status).toBe(409);

    const shortPassword = await request(app)
      .post('/api/staff')
      .set(auth(superToken))
      .send({ name: 'Outra Pessoa', email: 'outra@nutriplano.app', password: '123' });
    expect(shortPassword.status).toBe(400);

    const badEmail = await request(app)
      .post('/api/staff')
      .set(auth(superToken))
      .send({ name: 'Outra Pessoa', email: 'invalido', password: '123456' });
    expect(badEmail.status).toBe(400);
  });

  it('a nova nutricionista entra no painel, vê só os próprios pacientes e não gerencia a equipe', async () => {
    const nova = await login(NEW_EMAIL, NEW_PASSWORD);
    expect(nova.user.role).toBe('nutritionist');
    expect(nova.clientId).toBeNull();

    const clients = await request(app).get('/api/clients').set(auth(nova.token));
    expect(clients.status).toBe(200);
    expect(clients.body.clients).toEqual([]);

    expect((await request(app).get('/api/staff').set(auth(nova.token))).status).toBe(403);
  });

  it('superadmin atualiza dados e redefine a senha da nutricionista', async () => {
    const updated = await request(app)
      .put(`/api/staff/${maria.id}`)
      .set(auth(superToken))
      .send({ name: 'Dra. Teste Atualizada', email: NEW_EMAIL });
    expect(updated.status).toBe(200);
    expect(updated.body.staff.name).toBe('Dra. Teste Atualizada');

    const reset = await request(app)
      .post(`/api/staff/${maria.id}/password`)
      .set(auth(superToken))
      .send({ password: 'novaSenha456' });
    expect(reset.status).toBe(200);

    const oldPassword = await request(app)
      .post('/api/auth/login')
      .send({ email: NEW_EMAIL, password: NEW_PASSWORD });
    expect(oldPassword.status).toBe(401);

    const newPassword = await login(NEW_EMAIL, 'novaSenha456');
    expect(newPassword.user.role).toBe('nutritionist');
  });

  it('protege exclusões: superadmin e nutricionistas com pacientes não podem ser removidos', async () => {
    const list = await request(app).get('/api/staff').set(auth(superToken));
    const admin = list.body.staff.find((member) => member.role === 'admin');
    const marina = list.body.staff.find((member) => member.email === 'nutri@nutriplano.app');

    expect((await request(app).delete(`/api/staff/${admin.id}`).set(auth(superToken))).status).toBe(403);
    expect((await request(app).delete(`/api/staff/${marina.id}`).set(auth(superToken))).status).toBe(409);

    const removed = await request(app).delete(`/api/staff/${maria.id}`).set(auth(superToken));
    expect(removed.status).toBe(200);

    const loginAfter = await request(app)
      .post('/api/auth/login')
      .send({ email: NEW_EMAIL, password: 'novaSenha456' });
    expect(loginAfter.status).toBe(401);
  });
});

describe('API — lista de compras', () => {
  let staffToken;

  beforeAll(async () => {
    ({ token: staffToken } = await login('nutri@nutriplano.app', 'nutri123'));
  });

  it('gera a compra semanal do cardápio 1 com FC/FCor aplicados', async () => {
    const response = await request(app)
      .get('/api/plans/1/shopping?period=weekly&start=2026-12-23')
      .set(auth(staffToken));
    expect(response.status).toBe(200);
    const { plan, days, startDate, endDate, items, summary } = response.body;
    expect(plan).toMatchObject({ id: 1, clientId: 1, status: 'active' });
    expect(days).toBe(7);
    expect(startDate).toBe('2026-12-23');
    expect(endDate).toBe('2026-12-29');
    expect(items.length).toBeGreaterThan(20);
    expect(summary.totalMeals).toBe(35); // 7 dias × 5 refeições
    expect(summary.totalCost).toBeGreaterThan(0);
    expect(summary.avgKcalPerDay).toBeGreaterThan(1500);

    // Arroz branco cozido: 400 g prontos na semana ÷ FC 2,5 = 160 g de compra.
    const rice = items.find((item) => item.name === 'Arroz branco cozido');
    expect(rice).toBeTruthy();
    expect(rice.cookedG).toBe(400);
    expect(rice.grossG).toBeCloseTo(160, 2);
    expect(rice.purchaseQty).toBe(160);
  });

  it('quinzenal e mensal compram mais que a semana', async () => {
    const get = (period) =>
      request(app).get(`/api/plans/1/shopping?period=${period}`).set(auth(staffToken));

    const [weekly, biweekly, monthly] = await Promise.all([get('weekly'), get('biweekly'), get('monthly')]);
    expect([weekly.status, biweekly.status, monthly.status]).toEqual([200, 200, 200]);
    expect(weekly.body.days).toBe(7);
    expect(biweekly.body.days).toBe(14);
    expect(monthly.body.days).toBe(30);
    expect(biweekly.body.summary.totalMeals).toBe(70);
    expect(monthly.body.summary.totalMeals).toBe(150);
    expect(biweekly.body.summary.totalCost).toBeGreaterThan(weekly.body.summary.totalCost);
    expect(monthly.body.summary.totalCost).toBeGreaterThan(biweekly.body.summary.totalCost);
  });

  it('aceita days personalizado e rejeita período inválido', async () => {
    const custom = await request(app)
      .get('/api/plans/1/shopping?days=3&start=2026-12-23')
      .set(auth(staffToken));
    expect(custom.status).toBe(200);
    expect(custom.body.days).toBe(3);
    expect(custom.body.endDate).toBe('2026-12-25');

    const invalid = await request(app)
      .get('/api/plans/1/shopping?period=yearly')
      .set(auth(staffToken));
    expect(invalid.status).toBe(400);

    const invalidDate = await request(app)
      .get('/api/plans/1/shopping?period=weekly&start=2026-13-40')
      .set(auth(staffToken));
    expect(invalidDate.status).toBe(400);
  });
});

describe('API — experiência do paciente', () => {
  it('mostra o dia de hoje da Ana com 5 refeições e permite concluir/desmarcar', async () => {
    const ana = await login('ana@nutriplano.app', 'cliente123');
    expect(ana.clientId).toBe(1);

    const today = await request(app).get('/api/me/today').set(auth(ana.token));
    expect(today.status).toBe(200);
    expect(today.body.plan).toMatchObject({ id: 1, name: 'Equilíbrio diário', status: 'active' });
    expect(today.body.meals).toHaveLength(5);
    expect(today.body.totalMeals).toBe(5);
    expect(today.body.targets.kcal).toBeGreaterThan(1500);

    const meal = today.body.meals[0];
    const date = today.body.date;

    const done = await request(app)
      .post('/api/me/completions')
      .set(auth(ana.token))
      .send({ mealId: meal.id, date, completed: true });
    expect(done.status).toBe(200);
    expect(done.body.completed).toBe(true);

    const afterDone = await request(app).get('/api/me/today').set(auth(ana.token));
    expect(afterDone.body.meals.find((entry) => entry.id === meal.id).completed).toBe(true);

    const undone = await request(app)
      .post('/api/me/completions')
      .set(auth(ana.token))
      .send({ mealId: meal.id, date, completed: false });
    expect(undone.status).toBe(200);
    expect(undone.body.completed).toBe(false);
  });

  it('entrega o cardápio completo da semana com os 7 dias', async () => {
    const ana = await login('ana@nutriplano.app', 'cliente123');
    const response = await request(app).get('/api/me/plan').set(auth(ana.token));
    expect(response.status).toBe(200);
    expect(response.body.plan.week).toHaveLength(7);
    for (const day of response.body.plan.week) {
      expect(day.meals).toHaveLength(5);
      expect(day.totals.kcal).toBeGreaterThan(1000);
    }
  });

  it('paciente sem plano ativo recebe plan null e 404 nas compras', async () => {
    const fernanda = await login('fernanda@nutriplano.app', 'cliente123');
    const plan = await request(app).get('/api/me/plan').set(auth(fernanda.token));
    expect(plan.status).toBe(200);
    expect(plan.body.plan).toBeNull();

    const shopping = await request(app).get('/api/me/shopping').set(auth(fernanda.token));
    expect(shopping.status).toBe(404);

    const today = await request(app).get('/api/me/today').set(auth(fernanda.token));
    expect(today.status).toBe(200);
    expect(today.body.plan).toBeNull();
    expect(today.body.meals).toEqual([]);
  });

  it('gera a lista de compras do próprio paciente', async () => {
    const ana = await login('ana@nutriplano.app', 'cliente123');
    const weekly = await request(app).get('/api/me/shopping?period=weekly').set(auth(ana.token));
    expect(weekly.status).toBe(200);
    expect(weekly.body.items.length).toBeGreaterThan(20);
    const monthly = await request(app).get('/api/me/shopping?period=monthly').set(auth(ana.token));
    expect(monthly.body.summary.totalCost).toBeGreaterThan(weekly.body.summary.totalCost);
  });
});

describe('API — opções de cardápio e alternância semanal', () => {
  it('nutricionista define opções e o paciente escolhe por dia e alterna Semana A/B', async () => {
    const staff = await login('nutri@nutriplano.app', 'nutri123');
    const ana = await login('ana@nutriplano.app', 'cliente123');

    // Seed: 2 opções de café da manhã na Ana e escolhas alternadas nas duas semanas.
    const planResponse = await request(app).get('/api/plans/1').set(auth(staff.token));
    expect(planResponse.status).toBe(200);
    const plan = planResponse.body.plan;
    expect(plan.hasOptions).toBe(true);
    expect(plan.optionsBySlot.breakfast).toHaveLength(2);
    expect(plan.optionsBySlot.breakfast.map((option) => option.title)).toEqual([
      'Pão com ovo',
      'Pão com mel e café preto',
    ]);
    expect(plan.choices).toHaveLength(14);
    expect(plan.weekIndex).toBe(0);
    expect(plan.week[0].meals.find((meal) => meal.slot === 'breakfast')).toMatchObject({
      hasOptions: true,
      title: 'Pão com ovo',
    });
    expect(plan.week[1].meals.find((meal) => meal.slot === 'breakfast')).toMatchObject({
      hasOptions: true,
      title: 'Pão com mel e café preto',
    });
    // Continua tendo 5 refeições por dia mesmo com opções definidas.
    for (const day of plan.week) expect(day.meals).toHaveLength(5);

    const optionA = plan.optionsBySlot.breakfast[0];
    const optionB = plan.optionsBySlot.breakfast[1];

    const weekB = await request(app).get('/api/me/plan?week=1').set(auth(ana.token));
    expect(weekB.status).toBe(200);
    expect(weekB.body.plan.weekIndex).toBe(1);
    expect(weekB.body.plan.week[0].meals.find((meal) => meal.slot === 'breakfast').title).toBe(
      'Pão com mel e café preto',
    );
    expect((await request(app).get('/api/me/plan?week=9').set(auth(ana.token))).status).toBe(400);

    // Paciente escolhe "Pão com mel e café preto" na segunda-feira da Semana A.
    const chosen = await request(app)
      .post('/api/me/choices')
      .set(auth(ana.token))
      .send({ weekday: 0, slot: 'breakfast', week: 0, optionId: optionB.id, viewWeek: 0 });
    expect(chosen.status).toBe(200);
    expect(chosen.body.choice).toEqual({ weekday: 0, slot: 'breakfast', week: 0, optionId: optionB.id });
    expect(chosen.body.plan.week[0].meals.find((meal) => meal.slot === 'breakfast')).toMatchObject({
      optionId: optionB.id,
      title: 'Pão com mel e café preto',
    });

    // Validações: opção de outra refeição, horário fora do plano e dia inválido.
    const wrongSlot = await request(app)
      .post('/api/me/choices')
      .set(auth(ana.token))
      .send({ weekday: 0, slot: 'lunch', week: 0, optionId: optionB.id });
    expect(wrongSlot.status).toBe(404);
    const forbiddenSlot = await request(app)
      .post('/api/me/choices')
      .set(auth(ana.token))
      .send({ weekday: 0, slot: 'supper', week: 0, optionId: optionB.id });
    expect(forbiddenSlot.status).toBe(400);
    const badWeekday = await request(app)
      .post('/api/me/choices')
      .set(auth(ana.token))
      .send({ weekday: 7, slot: 'breakfast', week: 0, optionId: optionA.id });
    expect(badWeekday.status).toBe(400);

    // Inverter Semana A ↔ B troca as escolhas de segunda-feira.
    const beforeSwap = await request(app).get('/api/me/plan?week=0').set(auth(ana.token));
    const mondayA = beforeSwap.body.plan.week[0].meals.find((meal) => meal.slot === 'breakfast').optionId;
    const mondayB = beforeSwap.body.plan.choices.find(
      (choice) => choice.weekday === 0 && choice.slot === 'breakfast' && choice.week === 1,
    ).optionId;
    const swapped = await request(app)
      .post('/api/me/choices/swap')
      .set(auth(ana.token))
      .send({ viewWeek: 0 });
    expect(swapped.status).toBe(200);
    expect(swapped.body.plan.week[0].meals.find((meal) => meal.slot === 'breakfast').optionId).toBe(
      mondayB,
    );
    const afterSwapB = await request(app).get('/api/me/plan?week=1').set(auth(ana.token));
    expect(afterSwapB.body.plan.week[0].meals.find((meal) => meal.slot === 'breakfast').optionId).toBe(
      mondayA,
    );

    // Copiar as escolhas da Semana A para a Semana B.
    const copied = await request(app)
      .post('/api/me/choices/copy')
      .set(auth(ana.token))
      .send({ from: 0, to: 1, viewWeek: 1 });
    expect(copied.status).toBe(200);
    expect(copied.body.plan.weekIndex).toBe(1);
    expect(copied.body.plan.week[0].meals.find((meal) => meal.slot === 'breakfast').optionId).toBe(
      mondayB,
    );
    expect(
      (
        await request(app)
          .post('/api/me/choices/copy')
          .set(auth(ana.token))
          .send({ from: 1, to: 1 })
      ).status,
    ).toBe(400);
  });

  it('nutricionista cria, edita e remove opções de uma refeição', async () => {
    const staff = await login('nutri@nutriplano.app', 'nutri123');
    const ana = await login('ana@nutriplano.app', 'cliente123');

    const created = await request(app)
      .post('/api/plans/3/options')
      .set(auth(staff.token))
      .send({ slot: 'lunch', title: 'Almoço leve A', time: '12:30', guidance: 'Monte o prato colorido.' });
    expect(created.status).toBe(201);
    const optionAId = created.body.optionId;
    expect(created.body.plan.optionsBySlot.lunch).toHaveLength(1);
    expect(created.body.plan.optionsBySlot.lunch[0]).toMatchObject({
      id: optionAId,
      title: 'Almoço leve A',
      slot: 'lunch',
    });
    const resolved = created.body.plan.week[0].meals.find((meal) => meal.slot === 'lunch');
    expect(resolved).toMatchObject({ hasOptions: true, title: 'Almoço leve A', time: '12:30' });
    expect(created.body.plan.week.every((day) => day.meals.some((meal) => meal.slot === 'lunch'))).toBe(
      true,
    );

    // Adiciona alimento à opção.
    const withItem = await request(app)
      .post(`/api/plans/options/${optionAId}/items`)
      .set(auth(staff.token))
      .send({ foodId: 1, amountG: 100 });
    expect(withItem.status).toBe(201);
    const item = withItem.body.plan.optionsBySlot.lunch[0].items[0];
    expect(item).toMatchObject({ foodId: 1, amountG: 100 });
    expect(withItem.body.plan.optionsBySlot.lunch[0].totals.kcal).toBeGreaterThan(0);

    const editedItem = await request(app)
      .put(`/api/plans/option-items/${item.id}`)
      .set(auth(staff.token))
      .send({ amountG: 150 });
    expect(editedItem.status).toBe(200);
    expect(editedItem.body.plan.optionsBySlot.lunch[0].items[0].amountG).toBe(150);

    // Segunda opção + nome duplicado + horário fora da configuração de 4 refeições.
    const second = await request(app)
      .post('/api/plans/3/options')
      .set(auth(staff.token))
      .send({ slot: 'lunch', title: 'Almoço leve B' });
    expect(second.status).toBe(201);
    const optionBId = second.body.optionId;
    const duplicate = await request(app)
      .post('/api/plans/3/options')
      .set(auth(staff.token))
      .send({ slot: 'lunch', title: 'almoço leve a' });
    expect(duplicate.status).toBe(409);
    const invalidSlot = await request(app)
      .post('/api/plans/3/options')
      .set(auth(staff.token))
      .send({ slot: 'morning_snack', title: 'Lanche' });
    expect(invalidSlot.status).toBe(400);

    const renamed = await request(app)
      .put(`/api/plans/options/${optionBId}`)
      .set(auth(staff.token))
      .send({ title: 'Almoço leve B editado', time: '12:45' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.plan.options.find((option) => option.id === optionBId)).toMatchObject({
      title: 'Almoço leve B editado',
      time: '12:45',
    });

    // Refeições que servem de base para opções ficam bloqueadas para edição direta.
    const lockedMealId = resolved.id;
    expect(
      (
        await request(app)
          .put(`/api/plans/meals/${lockedMealId}`)
          .set(auth(staff.token))
          .send({ title: 'Outro nome' })
      ).status,
    ).toBe(409);
    expect(
      (
        await request(app)
          .post(`/api/plans/meals/${lockedMealId}/items`)
          .set(auth(staff.token))
          .send({ foodId: 1, amountG: 50 })
      ).status,
    ).toBe(409);
    expect((await request(app).delete(`/api/plans/meals/${lockedMealId}`).set(auth(staff.token))).status).toBe(409);

    // Paciente não pode editar opções; paciente sem plano ativo não escolhe.
    expect(
      (
        await request(app)
          .post('/api/plans/3/options')
          .set(auth(ana.token))
          .send({ slot: 'lunch', title: 'Bloqueado' })
      ).status,
    ).toBe(403);
    const fernanda = await login('fernanda@nutriplano.app', 'cliente123');
    expect(
      (
        await request(app)
          .post('/api/me/choices')
          .set(auth(fernanda.token))
          .send({ weekday: 0, slot: 'breakfast', week: 0, optionId: optionAId })
      ).status,
    ).toBe(404);

    // Remoção das opções devolve o cardápio fixo original (com os alimentos).
    expect((await request(app).delete(`/api/plans/options/${optionBId}`).set(auth(staff.token))).status).toBe(200);
    const removedLast = await request(app).delete(`/api/plans/options/${optionAId}`).set(auth(staff.token));
    expect(removedLast.status).toBe(200);
    expect(removedLast.body.plan.hasOptions).toBe(false);
    expect(removedLast.body.plan.optionsBySlot.lunch).toEqual([]);
    const backToFixed = removedLast.body.plan.week[0].meals.find((meal) => meal.slot === 'lunch');
    expect(backToFixed.hasOptions).toBeUndefined();
    expect(backToFixed.items.length).toBeGreaterThan(0);
    expect(backToFixed.title).toBe('Almoço');
  });
});

describe('API — canal de orientação', () => {
  it('nutricionista envia mensagem e paciente recebe com contador de não lidas', async () => {
    const staff = await login('nutri@nutriplano.app', 'nutri123');
    const fernanda = await login('fernanda@nutriplano.app', 'cliente123');

    // Marca como lidas antes de começar.
    await request(app).post('/api/clients/5/messages/read').set(auth(fernanda.token));

    const sent = await request(app)
      .post('/api/clients/5/messages')
      .set(auth(staff.token))
      .send({ body: 'Fernanda, bem-vinda! Vamos montar seu plano juntas.' });
    expect(sent.status).toBe(201);
    expect(sent.body.message.body).toContain('Fernanda');

    const today = await request(app).get('/api/me/today').set(auth(fernanda.token));
    expect(today.body.unreadMessages).toBeGreaterThanOrEqual(1);

    const list = await request(app).get('/api/clients/5/messages').set(auth(fernanda.token));
    expect(list.body.messages.at(-1).body).toContain('Fernanda');

    await request(app).post('/api/clients/5/messages/read').set(auth(fernanda.token));
    const afterRead = await request(app).get('/api/me/today').set(auth(fernanda.token));
    expect(afterRead.body.unreadMessages).toBe(0);
  });
});

describe('API — cadastro de pacientes', () => {
  it('nutricionista cadastra um novo paciente com acesso, peso inicial e vínculo correto', async () => {
    const staff = await login('nutri@nutriplano.app', 'nutri123');
    const email = `paciente.novo.${Date.now()}@nutriplano.app`;

    const created = await request(app)
      .post('/api/clients')
      .set(auth(staff.token))
      .send({
        name: 'Mariana Oliveira',
        email,
        password: 'senhaInicial123',
        phone: '(11) 99999-0000',
        birthDate: '1995-05-10',
        sex: 'Feminino',
        heightCm: 168,
        initialWeightKg: 72.5,
        goal: 'Emagrecimento saudável',
        activityLevel: 'Levemente ativa',
        mealsPerDay: 5,
        restrictions: 'Intolerância à lactose',
        notes: 'Prefere refeições práticas.',
        status: 'onboarding',
      });

    expect(created.status).toBe(201);
    expect(created.body.client).toMatchObject({
      name: 'Mariana Oliveira',
      email,
      nutritionistId: staff.user.id,
      mealsPerDay: 5,
      status: 'onboarding',
      goal: 'Emagrecimento saudável',
    });
    const clientId = created.body.client.id;
    expect(clientId).toBeGreaterThan(0);

    const list = await request(app).get('/api/clients').set(auth(staff.token));
    expect(list.status).toBe(200);
    expect(list.body.clients.some((client) => client.id === clientId)).toBe(true);

    const detail = await request(app).get(`/api/clients/${clientId}`).set(auth(staff.token));
    expect(detail.status).toBe(200);
    expect(detail.body.weights).toHaveLength(1);
    expect(detail.body.weights[0]).toMatchObject({ weightKg: 72.5, notes: 'Peso inicial' });

    const patient = await login(email, 'senhaInicial123');
    expect(patient.user.role).toBe('client');
    expect(patient.clientId).toBe(clientId);

    const duplicate = await request(app).post('/api/clients').set(auth(staff.token)).send({
      name: 'Outra Pessoa',
      email: email.toUpperCase(),
      password: 'senhaInicial123',
      mealsPerDay: 5,
    });
    expect(duplicate.status).toBe(409);
  });
});

describe('API — transferência de paciente entre nutricionistas', () => {
  it('transfere o paciente sem migrar o cardápio e mantém o histórico com a origem', async () => {
    const admin = await login('admin@nutriplano.app', 'admin123');
    const origem = await login('nutri@nutriplano.app', 'nutri123');
    const stamp = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    // Nutricionista de destino criada pelo superadmin.
    const destinoEmail = `destino.${stamp}@nutriplano.app`;
    const staffCreated = await request(app)
      .post('/api/staff')
      .set(auth(admin.token))
      .send({ name: 'Dra. Destino', email: destinoEmail, password: 'senhaInicial123' });
    expect(staffCreated.status).toBe(201);
    const destino = staffCreated.body.staff;
    const destinoLogin = await login(destinoEmail, 'senhaInicial123');

    // Paciente e cardápio ativo criados pela nutricionista de origem.
    const pacienteEmail = `transferencia.${stamp}@nutriplano.app`;
    const pacienteCriado = await request(app)
      .post('/api/clients')
      .set(auth(origem.token))
      .send({
        name: 'Paciente Transferido',
        email: pacienteEmail,
        password: 'senhaInicial123',
        mealsPerDay: 5,
        goal: 'Ganho de massa',
      });
    expect(pacienteCriado.status).toBe(201);
    const pacienteId = pacienteCriado.body.client.id;
    const pacienteLogin = await login(pacienteEmail, 'senhaInicial123');

    const planoCriado = await request(app)
      .post('/api/plans')
      .set(auth(origem.token))
      .send({
        clientId: pacienteId,
        name: 'Cardápio da nutricionista anterior',
        startDate: '2026-12-01',
        mealsPerDay: 5,
        status: 'active',
      });
    expect(planoCriado.status).toBe(201);
    const planoId = planoCriado.body.plan.id;

    // Lista de destinos disponível só para a equipe.
    const options = await request(app).get('/api/clients/nutritionists').set(auth(origem.token));
    expect(options.status).toBe(200);
    expect(options.body.nutritionists.some((item) => item.id === destino.id)).toBe(true);
    expect(options.body.nutritionists.some((item) => item.email === 'admin@nutriplano.app')).toBe(false);
    expect((await request(app).get('/api/clients/nutritionists').set(auth(pacienteLogin.token))).status).toBe(403);

    // Paciente e nutricionista sem vínculo não podem transferir.
    expect(
      (
        await request(app)
          .post(`/api/clients/${pacienteId}/transfer`)
          .set(auth(pacienteLogin.token))
          .send({ nutritionistId: destino.id })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/clients/${pacienteId}/transfer`)
          .set(auth(destinoLogin.token))
          .send({ nutritionistId: destino.id })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/clients/${pacienteId}/transfer`)
          .set(auth(origem.token))
          .send({ nutritionistId: 999999 })
      ).status,
    ).toBe(404);

    // Transferência feita pela nutricionista responsável.
    const transferido = await request(app)
      .post(`/api/clients/${pacienteId}/transfer`)
      .set(auth(origem.token))
      .send({ nutritionistId: destino.id });
    expect(transferido.status).toBe(200);
    expect(transferido.body.client).toMatchObject({
      id: pacienteId,
      name: 'Paciente Transferido',
      email: pacienteEmail,
      nutritionistId: destino.id,
    });
    expect(transferido.body.nutritionist).toMatchObject({
      id: destino.id,
      name: 'Dra. Destino',
      email: destinoEmail,
    });

    // Origem perde o acesso ao paciente, mas mantém o cardápio no histórico (somente leitura).
    expect((await request(app).get(`/api/clients/${pacienteId}`).set(auth(origem.token))).status).toBe(403);
    const planoOrigem = await request(app).get(`/api/plans/${planoId}`).set(auth(origem.token));
    expect(planoOrigem.status).toBe(200);
    expect(planoOrigem.body.plan).toMatchObject({
      id: planoId,
      status: 'archived',
      nutritionistId: origem.user.id,
      clientNutritionistId: destino.id,
    });
    expect(
      (
        await request(app)
          .put(`/api/plans/${planoId}`)
          .set(auth(origem.token))
          .send({ name: 'Tentativa de edição' })
      ).status,
    ).toBe(403);

    // Destino vê o paciente, mas não o cardápio antigo: começa sem plano ativo.
    const detalhe = await request(app).get(`/api/clients/${pacienteId}`).set(auth(destinoLogin.token));
    expect(detalhe.status).toBe(200);
    expect(detalhe.body.nutritionist.id).toBe(destino.id);
    expect(detalhe.body.activePlan).toBeNull();
    expect(detalhe.body.plans).toEqual([]);
    expect(detalhe.body.client.activePlan).toBeNull();
    expect(detalhe.body.client.latestPlan).toBeNull();
    expect((await request(app).get(`/api/plans/${planoId}`).set(auth(destinoLogin.token))).status).toBe(403);
    const destinoPlanos = await request(app).get('/api/plans').set(auth(destinoLogin.token));
    expect(destinoPlanos.body.plans.some((plan) => plan.id === planoId)).toBe(false);
    const origemPlanos = await request(app).get('/api/plans').set(auth(origem.token));
    expect(origemPlanos.body.plans.find((plan) => plan.id === planoId)).toMatchObject({
      id: planoId,
      status: 'archived',
      canEdit: false,
    });

    const destinoClientes = await request(app).get('/api/clients').set(auth(destinoLogin.token));
    expect(destinoClientes.body.clients.some((client) => client.id === pacienteId)).toBe(true);
    const origemClientes = await request(app).get('/api/clients').set(auth(origem.token));
    expect(origemClientes.body.clients.some((client) => client.id === pacienteId)).toBe(false);
    const equipe = await request(app).get('/api/staff').set(auth(admin.token));
    expect(equipe.body.staff.find((member) => member.id === destino.id)).toMatchObject({
      clientsCount: 1,
      activePlansCount: 0,
    });

    // O mesmo login e e-mail continuam valendo; o paciente fica sem plano ativo.
    const pacienteDepois = await login(pacienteEmail, 'senhaInicial123');
    expect(pacienteDepois.clientId).toBe(pacienteId);
    const pacienteHoje = await request(app).get('/api/me/today').set(auth(pacienteDepois.token));
    expect(pacienteHoje.status).toBe(200);
    expect(pacienteHoje.body.plan).toBeNull();
    expect(pacienteHoje.body.meals).toEqual([]);
    const pacientePlano = await request(app).get('/api/me/plan').set(auth(pacienteDepois.token));
    expect(pacientePlano.status).toBe(200);
    expect(pacientePlano.body.plan).toBeNull();
    expect((await request(app).get(`/api/plans/${planoId}`).set(auth(pacienteDepois.token))).status).toBe(403);
    const duplicado = await request(app)
      .post('/api/clients')
      .set(auth(destinoLogin.token))
      .send({
        name: 'Outro Cadastro',
        email: pacienteEmail,
        password: 'senhaInicial123',
        mealsPerDay: 5,
      });
    expect(duplicado.status).toBe(409);
    expect(duplicado.body.error).toContain('transfira');
    expect(
      (
        await request(app)
          .post(`/api/clients/${pacienteId}/transfer`)
          .set(auth(destinoLogin.token))
          .send({ nutritionistId: destino.id })
      ).status,
    ).toBe(409);

    // Superadmin também pode transferir (devolvendo para a origem).
    const devolvido = await request(app)
      .post(`/api/clients/${pacienteId}/transfer`)
      .set(auth(admin.token))
      .send({ nutritionistId: origem.user.id });
    expect(devolvido.status).toBe(200);
    expect(devolvido.body.client.nutritionistId).toBe(origem.user.id);
    const planoOrigemDepois = await request(app).get(`/api/plans/${planoId}`).set(auth(origem.token));
    expect(planoOrigemDepois.status).toBe(200);
    expect(planoOrigemDepois.body.plan).toMatchObject({
      id: planoId,
      status: 'archived',
      nutritionistId: origem.user.id,
      clientNutritionistId: origem.user.id,
    });
    expect((await request(app).get(`/api/plans/${planoId}`).set(auth(destinoLogin.token))).status).toBe(403);
  });
});

describe('API — troca de nutricionista pelo próprio paciente', () => {
  it('paciente escolhe outra nutricionista no perfil sem migrar o cardápio', async () => {
    const admin = await login('admin@nutriplano.app', 'admin123');
    const origem = await login('nutri@nutriplano.app', 'nutri123');
    const stamp = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    const destinoEmail = `perfil.destino.${stamp}@nutriplano.app`;
    const staffCreated = await request(app)
      .post('/api/staff')
      .set(auth(admin.token))
      .send({ name: 'Dra. Destino Perfil', email: destinoEmail, password: 'senhaInicial123' });
    expect(staffCreated.status).toBe(201);
    const destino = staffCreated.body.staff;
    const destinoLogin = await login(destinoEmail, 'senhaInicial123');

    const pacienteEmail = `perfil.paciente.${stamp}@nutriplano.app`;
    const pacienteCriado = await request(app)
      .post('/api/clients')
      .set(auth(origem.token))
      .send({
        name: 'Paciente Perfil',
        email: pacienteEmail,
        password: 'senhaInicial123',
        mealsPerDay: 5,
      });
    expect(pacienteCriado.status).toBe(201);
    const pacienteId = pacienteCriado.body.client.id;
    const pacienteLogin = await login(pacienteEmail, 'senhaInicial123');

    const planoCriado = await request(app)
      .post('/api/plans')
      .set(auth(origem.token))
      .send({
        clientId: pacienteId,
        name: 'Cardápio da responsável atual',
        startDate: '2026-12-01',
        mealsPerDay: 5,
        status: 'active',
      });
    expect(planoCriado.status).toBe(201);
    const planoId = planoCriado.body.plan.id;

    const opcoes = await request(app).get('/api/me/nutritionists').set(auth(pacienteLogin.token));
    expect(opcoes.status).toBe(200);
    expect(opcoes.body.nutritionists.some((item) => item.id === destino.id)).toBe(true);
    expect(opcoes.body.nutritionists.some((item) => item.id === origem.user.id)).toBe(false);
    expect((await request(app).get('/api/me/nutritionists').set(auth(origem.token))).status).toBe(403);

    expect(
      (
        await request(app)
          .put('/api/me/nutritionist')
          .set(auth(pacienteLogin.token))
          .send({ nutritionistId: origem.user.id })
      ).status,
    ).toBe(409);
    expect(
      (
        await request(app)
          .put('/api/me/nutritionist')
          .set(auth(pacienteLogin.token))
          .send({ nutritionistId: 999999 })
      ).status,
    ).toBe(404);

    const trocado = await request(app)
      .put('/api/me/nutritionist')
      .set(auth(pacienteLogin.token))
      .send({ nutritionistId: destino.id });
    expect(trocado.status).toBe(200);
    expect(trocado.body).toMatchObject({
      ok: true,
      nutritionist: { id: destino.id, name: 'Dra. Destino Perfil' },
    });

    // O prontuário muda de responsável, mas o cardápio fica com a origem e é arquivado.
    expect((await request(app).get(`/api/clients/${pacienteId}`).set(auth(origem.token))).status).toBe(403);
    const planoOrigem = await request(app).get(`/api/plans/${planoId}`).set(auth(origem.token));
    expect(planoOrigem.status).toBe(200);
    expect(planoOrigem.body.plan).toMatchObject({
      id: planoId,
      status: 'archived',
      nutritionistId: origem.user.id,
      clientNutritionistId: destino.id,
    });
    expect(
      (
        await request(app)
          .put(`/api/plans/${planoId}`)
          .set(auth(origem.token))
          .send({ status: 'active' })
      ).status,
    ).toBe(403);

    expect((await request(app).get(`/api/plans/${planoId}`).set(auth(destinoLogin.token))).status).toBe(403);
    const detalhe = await request(app).get(`/api/clients/${pacienteId}`).set(auth(destinoLogin.token));
    expect(detalhe.status).toBe(200);
    expect(detalhe.body.nutritionist.id).toBe(destino.id);
    expect(detalhe.body.activePlan).toBeNull();
    expect(detalhe.body.plans).toEqual([]);
    expect(detalhe.body.client.activePlan).toBeNull();
    expect(detalhe.body.client.latestPlan).toBeNull();

    // O paciente continua com o mesmo login e fica sem plano ativo até a nova montar um novo.
    const pacienteDepois = await login(pacienteEmail, 'senhaInicial123');
    expect(pacienteDepois.clientId).toBe(pacienteId);
    const pacientePlano = await request(app).get('/api/me/plan').set(auth(pacienteDepois.token));
    expect(pacientePlano.status).toBe(200);
    expect(pacientePlano.body.plan).toBeNull();
    const perfil = await request(app).get(`/api/clients/${pacienteId}`).set(auth(pacienteDepois.token));
    expect(perfil.status).toBe(200);
    expect(perfil.body.nutritionist.id).toBe(destino.id);
    expect(perfil.body.activePlan).toBeNull();
    expect(perfil.body.plans).toEqual([]);

    // A nova responsável já pode montar e publicar um novo cardápio para o paciente.
    const novoPlano = await request(app)
      .post('/api/plans')
      .set(auth(destinoLogin.token))
      .send({
        clientId: pacienteId,
        name: 'Novo cardápio da nova responsável',
        startDate: '2026-12-25',
        mealsPerDay: 5,
        status: 'active',
      });
    expect(novoPlano.status).toBe(201);
    const pacienteComNovoPlano = await request(app)
      .get('/api/me/plan')
      .set(auth(pacienteDepois.token));
    expect(pacienteComNovoPlano.status).toBe(200);
    expect(pacienteComNovoPlano.body.plan).toMatchObject({
      name: 'Novo cardápio da nova responsável',
    });
  });
});
