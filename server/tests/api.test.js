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
  seedIfEmpty();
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
