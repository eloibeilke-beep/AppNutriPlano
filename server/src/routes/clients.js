import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db, nowISO } from '../db.js';
import { canAccessClient, canEditClient, requireAuth, requireStaff } from '../auth.js';
import {
  AVATAR_COLORS,
  getActivePlanRow,
  getClientRow,
  getPlanRow,
  getWeightRows,
  hydratePlan,
  listClientRows,
  summarizeClient,
  todayISO,
  transferClientNutritionist,
} from '../helpers.js';
import {
  ISODate,
  optionalDate,
  optionalNumber,
  optionalText,
  parseBody,
  parseId,
  trimmedString,
} from '../validate.js';
import { buildPlanShopping, parseShoppingQuery } from '../shoppingService.js';

const router = Router();

const mealsPerDaySchema = z.coerce
  .number()
  .int('Refeições por dia deve ser um número inteiro.')
  .min(4, 'O plano deve ter entre 4 e 6 refeições por dia.')
  .max(6, 'O plano deve ter entre 4 e 6 refeições por dia.');

const clientFields = {
  phone: optionalText(40),
  birthDate: optionalDate,
  sex: optionalText(20),
  heightCm: optionalNumber(80, 250, 'Altura'),
  goal: optionalText(160),
  activityLevel: optionalText(80),
  mealsPerDay: mealsPerDaySchema,
  restrictions: optionalText(1000),
  notes: optionalText(2000),
  status: z.enum(['active', 'onboarding', 'inactive']).optional(),
};

const emailSchema = z
  .string()
  .trim()
  .email('Informe um e-mail válido.')
  .transform((value) => value.toLowerCase());
const nameSchema = z.string().trim().min(2, 'Informe o nome completo do paciente.');

const createClientSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: z.string().min(6, 'A senha precisa ter pelo menos 6 caracteres.'),
  ...clientFields,
  initialWeightKg: optionalNumber(20, 400, 'Peso inicial'),
});

const updateClientSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  ...clientFields,
});

const transferClientSchema = z.object({
  nutritionistId: z.coerce
    .number()
    .int('Selecione uma nutricionista de destino válida.')
    .positive('Selecione uma nutricionista de destino válida.'),
});

router.use(requireAuth);

// Lista de pacientes (nutricionista/admin)
router.get('/', requireStaff, (req, res) => {
  const includeAll = req.user.role === 'admin';
  const rows = listClientRows(req.user.id, includeAll);
  const clients = rows.map((row) => summarizeClient(row, req.user));
  res.json({ clients });
});

// Nutricionistas disponíveis como destino de transferência de paciente
router.get('/nutritionists', requireStaff, (_req, res) => {
  const nutritionists = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.avatar_color AS avatarColor,
              (SELECT COUNT(*) FROM clients c WHERE c.nutritionist_id = u.id) AS clientsCount
       FROM users u
       WHERE u.role = 'nutritionist'
       ORDER BY u.name COLLATE NOCASE, u.id`,
    )
    .all();
  res.json({ nutritionists });
});

// Cria paciente + usuário de acesso
router.post('/', requireStaff, (req, res) => {
  const data = parseBody(createClientSchema, req, res);
  if (!data) return;

  const existing = db.prepare('SELECT id, role FROM users WHERE lower(email) = ?').get(data.email);
  if (existing) {
    return res.status(409).json({
      error:
        existing.role === 'client'
          ? 'Já existe um paciente com este e-mail. Para trocar de nutricionista, transfira o prontuário em vez de criar um novo cadastro.'
          : 'Já existe uma conta com este e-mail.',
    });
  }

  const created = db.transaction(() => {
    const now = nowISO();
    const userCount = db.prepare('SELECT COUNT(*) AS total FROM users').get().total;
    const color = AVATAR_COLORS[userCount % AVATAR_COLORS.length];
    const passwordHash = bcrypt.hashSync(data.password, 10);
    const userResult = db
      .prepare(
        `INSERT INTO users (name, email, password_hash, role, avatar_color, created_at)
         VALUES (?, ?, ?, 'client', ?, ?)`,
      )
      .run(data.name, data.email, passwordHash, color, now);
    const clientResult = db
      .prepare(
        `INSERT INTO clients
         (user_id, nutritionist_id, phone, birth_date, sex, height_cm, goal, activity_level,
          meals_per_day, restrictions, notes, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        userResult.lastInsertRowid,
        req.user.id,
        data.phone,
        data.birthDate,
        data.sex || null,
        data.heightCm,
        data.goal,
        data.activityLevel || null,
        data.mealsPerDay,
        data.restrictions,
        data.notes,
        data.status || 'onboarding',
        now,
      );
    const clientId = Number(clientResult.lastInsertRowid);
    if (data.initialWeightKg != null) {
      db.prepare(
        `INSERT INTO weight_logs (client_id, date, weight_kg, notes, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(clientId, todayISO(), data.initialWeightKg, 'Peso inicial', now);
    }
    return clientId;
  })();

  const row = getClientRow(created);
  return res.status(201).json({ client: summarizeClient(row, req.user) });
});

// Detalhe do paciente
router.get('/:id', (req, res) => {
  const clientId = parseId(req.params.id);
  if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  const row = getClientRow(clientId);
  if (!row) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (!canAccessClient(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });

  const activeRow = getActivePlanRow(
    clientId,
    req.user.role === 'nutritionist' ? req.user.id : null,
  );
  const activePlan = activeRow ? hydratePlan(activeRow.id) : null;

  let planRows;
  if (req.user.role === 'admin') {
    planRows = db
      .prepare(
        `SELECT id FROM plans WHERE client_id = ? AND status != 'archived'
         ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, updated_at DESC`,
      )
      .all(clientId);
  } else if (req.user.role === 'nutritionist') {
    // A nova responsável não vê os cardápios que ficaram no histórico da anterior.
    planRows = db
      .prepare(
        `SELECT id FROM plans WHERE client_id = ? AND nutritionist_id = ? AND status != 'archived'
         ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END, updated_at DESC`,
      )
      .all(clientId, req.user.id);
  } else {
    planRows = activeRow ? [{ id: activeRow.id }] : [];
  }
  const plans = planRows
    .map((r) => hydratePlan(r.id))
    .filter(Boolean)
    .map((plan) => ({
      id: plan.id,
      name: plan.name,
      status: plan.status,
      startDate: plan.startDate,
      mealsPerDay: plan.mealsPerDay,
      avgTotals: plan.avgTotals,
      activeDays: plan.activeDays,
      totalConfiguredMeals: plan.totalConfiguredMeals,
      updatedAt: plan.updatedAt,
    }));

  const nutritionist = db
    .prepare('SELECT id, name, email, avatar_color AS avatarColor FROM users WHERE id = ?')
    .get(row.nutritionistId);

  res.json({
    client: summarizeClient(row, req.user),
    activePlan,
    plans,
    weights: getWeightRows(clientId),
    nutritionist: nutritionist ?? null,
  });
});

// Transfere o paciente para outra nutricionista sem migrar o cardápio
router.post('/:id/transfer', requireStaff, (req, res) => {
  const clientId = parseId(req.params.id);
  if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  const row = getClientRow(clientId);
  if (!row) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (!canEditClient(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });

  const data = parseBody(transferClientSchema, req, res);
  if (!data) return;

  const target = db
    .prepare(
      `SELECT id, name, email, avatar_color AS avatarColor FROM users
       WHERE id = ? AND role = 'nutritionist'`,
    )
    .get(data.nutritionistId);
  if (!target) {
    return res.status(404).json({ error: 'Selecione uma nutricionista de destino válida.' });
  }
  if (target.id === row.nutritionistId) {
    return res.status(409).json({ error: 'O paciente já está com esta nutricionista.' });
  }

  // O cardápio não acompanha a troca: o ativo é arquivado e permanece com a
  // nutricionista anterior; a nova responsável começa sem plano ativo.
  transferClientNutritionist(clientId, target.id);

  const updated = getClientRow(clientId);
  res.json({
    client: summarizeClient(updated, req.user),
    nutritionist: {
      id: target.id,
      name: target.name,
      email: target.email,
      avatarColor: target.avatarColor || 'emerald',
    },
  });
});

// Atualiza dados cadastrais do paciente
router.put('/:id', (req, res) => {
  const clientId = parseId(req.params.id);
  if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  const row = getClientRow(clientId);
  if (!row) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (!canEditClient(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });

  const data = parseBody(updateClientSchema, req, res);
  if (!data) return;

  const emailOwner = db
    .prepare('SELECT id FROM users WHERE lower(email) = ? AND id != ?')
    .get(data.email, row.userId);
  if (emailOwner) return res.status(409).json({ error: 'Já existe uma conta com este e-mail.' });

  db.transaction(() => {
    db.prepare('UPDATE users SET name = ?, email = ? WHERE id = ?').run(data.name, data.email, row.userId);
    db.prepare(
      `UPDATE clients SET phone = ?, birth_date = ?, sex = ?, height_cm = ?, goal = ?,
         activity_level = ?, meals_per_day = ?, restrictions = ?, notes = ?, status = ?
       WHERE id = ?`,
    ).run(
      data.phone,
      data.birthDate,
      data.sex || null,
      data.heightCm,
      data.goal,
      data.activityLevel || null,
      data.mealsPerDay,
      data.restrictions,
      data.notes,
      data.status || row.status,
      clientId,
    );
  })();

  res.json({ client: summarizeClient(getClientRow(clientId), req.user) });
});

// Lista de compras do paciente (plano ativo ou plano informado)
router.get('/:id/shopping', (req, res) => {
  const clientId = parseId(req.params.id);
  if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  const row = getClientRow(clientId);
  if (!row) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (!canAccessClient(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });

  const query = parseShoppingQuery(req.query);
  if (query.error) return res.status(400).json({ error: query.error });

  let planRow = null;
  if (req.query.planId) {
    const planId = parseId(req.query.planId);
    if (!planId) return res.status(400).json({ error: 'Plano inválido.' });
    planRow = getPlanRow(planId);
    if (!planRow || planRow.clientId !== clientId) {
      return res.status(404).json({ error: 'Cardápio não encontrado para este paciente.' });
    }
    if (req.user.role === 'nutritionist' && planRow.nutritionistId !== req.user.id) {
      return res.status(403).json({ error: 'Acesso negado.' });
    }
    if (req.user.role === 'client' && planRow.status !== 'active') {
      return res.status(403).json({ error: 'Acesso negado.' });
    }
  } else {
    planRow = getActivePlanRow(
      clientId,
      req.user.role === 'nutritionist' ? req.user.id : null,
    );
    if (!planRow) {
      return res.status(404).json({ error: 'Este paciente ainda não possui um cardápio ativo.' });
    }
  }

  const shopping = buildPlanShopping(planRow.id, { startDate: query.startDate, days: query.days });
  res.json(shopping);
});

// ---------- Mensagens / orientações ----------

router.get('/:id/messages', (req, res) => {
  const clientId = parseId(req.params.id);
  if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  const row = getClientRow(clientId);
  if (!row) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (!canAccessClient(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });

  const messages = db
    .prepare(
      `SELECT m.id, m.client_id AS clientId, m.sender_id AS senderId, u.name AS senderName,
              u.role AS senderRole, m.body, m.created_at AS createdAt, m.read_at AS readAt
       FROM messages m JOIN users u ON u.id = m.sender_id
       WHERE m.client_id = ? ORDER BY m.created_at ASC, m.id ASC`,
    )
    .all(clientId);
  res.json({ messages });
});

router.post('/:id/messages', (req, res) => {
  const clientId = parseId(req.params.id);
  if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  const row = getClientRow(clientId);
  if (!row) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (!canAccessClient(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });

  const schema = z.object({
    body: z.string().trim().min(1, 'Escreva uma mensagem.').max(2000, 'Mensagem muito longa.'),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;

  const now = nowISO();
  const result = db
    .prepare('INSERT INTO messages (client_id, sender_id, body, created_at) VALUES (?, ?, ?, ?)')
    .run(clientId, req.user.id, data.body, now);
  const message = db
    .prepare(
      `SELECT m.id, m.client_id AS clientId, m.sender_id AS senderId, u.name AS senderName,
              u.role AS senderRole, m.body, m.created_at AS createdAt, m.read_at AS readAt
       FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?`,
    )
    .get(result.lastInsertRowid);
  res.status(201).json({ message });
});

router.post('/:id/messages/read', (req, res) => {
  const clientId = parseId(req.params.id);
  if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  const row = getClientRow(clientId);
  if (!row) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (!canAccessClient(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });

  const info = db
    .prepare(
      `UPDATE messages SET read_at = ?
       WHERE client_id = ? AND sender_id != ? AND read_at IS NULL`,
    )
    .run(nowISO(), clientId, req.user.id);
  res.json({ updated: info.changes });
});

// ---------- Evolução / medidas ----------

router.get('/:id/weights', (req, res) => {
  const clientId = parseId(req.params.id);
  if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  const row = getClientRow(clientId);
  if (!row) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (!canAccessClient(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });
  res.json({ weights: getWeightRows(clientId) });
});

router.post('/:id/weights', (req, res) => {
  const clientId = parseId(req.params.id);
  if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  const row = getClientRow(clientId);
  if (!row) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (!canAccessClient(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });

  const schema = z.object({
    date: ISODate,
    weightKg: z.coerce.number().min(20, 'Peso inválido.').max(400, 'Peso inválido.'),
    waistCm: optionalNumber(30, 250, 'Cintura'),
    notes: optionalText(500),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;

  db.prepare(
    `INSERT INTO weight_logs (client_id, date, weight_kg, waist_cm, notes, created_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(client_id, date) DO UPDATE SET
       weight_kg = excluded.weight_kg, waist_cm = excluded.waist_cm, notes = excluded.notes`,
  ).run(clientId, data.date, data.weightKg, data.waistCm, data.notes, nowISO());

  res.status(201).json({ weights: getWeightRows(clientId) });
});

export default router;
