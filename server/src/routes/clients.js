import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { canAccessClient, canEditClient, requireAuth, requireStaff } from '../auth.js';
import { AVATAR_COLORS } from '../helpers.js';
import {
  compareText,
  createClientWithUser,
  createMessageRecord,
  findUserByEmail,
  getActivePlanRow,
  getClientRow,
  getPlanRow,
  getUserById,
  getWeightRows,
  hydratePlan,
  listClientRows,
  listMessagesByClient,
  listPlanRows,
  listStaffRows,
  listUsers,
  markMessagesRead,
  summarizeClient,
  transferClientNutritionist,
  updateClientRecord,
  upsertWeightLog,
} from '../repo.js';
import {
  ISODate,
  optionalDate,
  optionalNumber,
  optionalText,
  parseBody,
  parseId,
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
router.get('/', requireStaff, async (req, res) => {
  const includeAll = req.user.role === 'admin';
  const rows = await listClientRows(req.user.id, includeAll);
  const clients = await Promise.all(rows.map((row) => summarizeClient(row, req.user)));
  res.json({ clients });
});

// Nutricionistas disponíveis como destino de transferência de paciente
router.get('/nutritionists', requireStaff, async (_req, res) => {
  const staff = await listStaffRows();
  const nutritionists = staff
    .filter((member) => member.role === 'nutritionist')
    .map((member) => ({
      id: member.id,
      name: member.name,
      email: member.email,
      avatarColor: member.avatarColor,
      clientsCount: member.clientsCount,
    }))
    .sort((a, b) => compareText(a.name, b.name) || a.id - b.id);
  res.json({ nutritionists });
});

// Cria paciente + usuário de acesso
router.post('/', requireStaff, async (req, res) => {
  const data = parseBody(createClientSchema, req, res);
  if (!data) return;

  const existing = await findUserByEmail(data.email);
  if (existing) {
    return res.status(409).json({
      error:
        existing.role === 'client'
          ? 'Já existe um paciente com este e-mail. Para trocar de nutricionista, transfira o prontuário em vez de criar um novo cadastro.'
          : 'Já existe uma conta com este e-mail.',
    });
  }

  const userCount = (await listUsers()).length;
  const color = AVATAR_COLORS[userCount % AVATAR_COLORS.length];
  const passwordHash = bcrypt.hashSync(data.password, 10);
  const clientId = await createClientWithUser({
    name: data.name,
    email: data.email,
    passwordHash,
    avatarColor: color,
    nutritionistId: req.user.id,
    fields: data,
    initialWeightKg: data.initialWeightKg,
  });

  const row = await getClientRow(clientId);
  return res.status(201).json({ client: await summarizeClient(row, req.user) });
});

// Detalhe do paciente
router.get('/:id', async (req, res) => {
  const clientId = parseId(req.params.id);
  if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  const row = await getClientRow(clientId);
  if (!row) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (!canAccessClient(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });

  const activeRow = await getActivePlanRow(
    clientId,
    req.user.role === 'nutritionist' ? req.user.id : null,
  );
  const activePlan = activeRow ? await hydratePlan(activeRow.id) : null;

  let planRows;
  if (req.user.role === 'admin') {
    planRows = (await listPlanRows(clientId, null, true)).filter(
      (plan) => plan.status !== 'archived',
    );
  } else if (req.user.role === 'nutritionist') {
    // A nova responsável não vê os cardápios que ficaram no histórico da anterior.
    planRows = (await listPlanRows(clientId, req.user.id, false)).filter(
      (plan) => plan.nutritionistId === req.user.id && plan.status !== 'archived',
    );
  } else {
    planRows = activeRow ? [activeRow] : [];
  }
  const plans = (
    await Promise.all(planRows.map((planRow) => hydratePlan(planRow.id)))
  )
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

  const nutritionistRow = await getUserById(row.nutritionistId);
  const nutritionist = nutritionistRow
    ? {
        id: nutritionistRow.id,
        name: nutritionistRow.name,
        email: nutritionistRow.email,
        avatarColor: nutritionistRow.avatarColor || 'emerald',
      }
    : null;

  res.json({
    client: await summarizeClient(row, req.user),
    activePlan,
    plans,
    weights: await getWeightRows(clientId),
    nutritionist,
  });
});

// Transfere o paciente para outra nutricionista sem migrar o cardápio
router.post('/:id/transfer', requireStaff, async (req, res) => {
  const clientId = parseId(req.params.id);
  if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  const row = await getClientRow(clientId);
  if (!row) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (!canEditClient(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });

  const data = parseBody(transferClientSchema, req, res);
  if (!data) return;

  const target = await getUserById(data.nutritionistId);
  if (!target || target.role !== 'nutritionist') {
    return res.status(404).json({ error: 'Selecione uma nutricionista de destino válida.' });
  }
  if (target.id === row.nutritionistId) {
    return res.status(409).json({ error: 'O paciente já está com esta nutricionista.' });
  }

  // O cardápio não acompanha a troca: o ativo é arquivado e permanece com a
  // nutricionista anterior; a nova responsável começa sem plano ativo.
  await transferClientNutritionist(clientId, target.id);

  const updated = await getClientRow(clientId);
  res.json({
    client: await summarizeClient(updated, req.user),
    nutritionist: {
      id: target.id,
      name: target.name,
      email: target.email,
      avatarColor: target.avatarColor || 'emerald',
    },
  });
});

// Atualiza dados cadastrais do paciente
router.put('/:id', async (req, res) => {
  const clientId = parseId(req.params.id);
  if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  const row = await getClientRow(clientId);
  if (!row) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (!canEditClient(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });

  const data = parseBody(updateClientSchema, req, res);
  if (!data) return;

  const emailOwner = await findUserByEmail(data.email);
  if (emailOwner && emailOwner.id !== row.userId) {
    return res.status(409).json({ error: 'Já existe uma conta com este e-mail.' });
  }

  await updateClientRecord(row, data);
  res.json({ client: await summarizeClient(await getClientRow(clientId), req.user) });
});

// Lista de compras do paciente (plano ativo ou plano informado)
router.get('/:id/shopping', async (req, res) => {
  const clientId = parseId(req.params.id);
  if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  const row = await getClientRow(clientId);
  if (!row) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (!canAccessClient(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });

  const query = parseShoppingQuery(req.query);
  if (query.error) return res.status(400).json({ error: query.error });

  let planRow = null;
  if (req.query.planId) {
    const planId = parseId(req.query.planId);
    if (!planId) return res.status(400).json({ error: 'Plano inválido.' });
    planRow = await getPlanRow(planId);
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
    planRow = await getActivePlanRow(
      clientId,
      req.user.role === 'nutritionist' ? req.user.id : null,
    );
    if (!planRow) {
      return res.status(404).json({ error: 'Este paciente ainda não possui um cardápio ativo.' });
    }
  }

  const shopping = await buildPlanShopping(planRow.id, {
    startDate: query.startDate,
    days: query.days,
  });
  res.json(shopping);
});

// ---------- Mensagens / orientações ----------

router.get('/:id/messages', async (req, res) => {
  const clientId = parseId(req.params.id);
  if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  const row = await getClientRow(clientId);
  if (!row) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (!canAccessClient(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });

  const messages = await listMessagesByClient(clientId);
  res.json({ messages });
});

router.post('/:id/messages', async (req, res) => {
  const clientId = parseId(req.params.id);
  if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  const row = await getClientRow(clientId);
  if (!row) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (!canAccessClient(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });

  const schema = z.object({
    body: z.string().trim().min(1, 'Escreva uma mensagem.').max(2000, 'Mensagem muito longa.'),
  });
  const data = parseBody(schema, req, res);
  if (!data) return;

  const message = await createMessageRecord(row, req.user, data.body);
  res.status(201).json({ message });
});

router.post('/:id/messages/read', async (req, res) => {
  const clientId = parseId(req.params.id);
  if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  const row = await getClientRow(clientId);
  if (!row) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (!canAccessClient(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });

  const updated = await markMessagesRead(clientId, req.user.id);
  res.json({ updated });
});

// ---------- Evolução / medidas ----------

router.get('/:id/weights', async (req, res) => {
  const clientId = parseId(req.params.id);
  if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  const row = await getClientRow(clientId);
  if (!row) return res.status(404).json({ error: 'Paciente não encontrado.' });
  if (!canAccessClient(req.user, row)) return res.status(403).json({ error: 'Acesso negado.' });
  res.json({ weights: await getWeightRows(clientId) });
});

router.post('/:id/weights', async (req, res) => {
  const clientId = parseId(req.params.id);
  if (!clientId) return res.status(400).json({ error: 'Paciente inválido.' });
  const row = await getClientRow(clientId);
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

  const weights = await upsertWeightLog(clientId, data);
  res.status(201).json({ weights });
});

export default router;
