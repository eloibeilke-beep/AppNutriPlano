import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { requireAuth, requireSuperadmin } from '../auth.js';
import { AVATAR_COLORS } from '../helpers.js';
import { parseBody, parseId } from '../validate.js';
import {
  createUserRecord,
  deleteUserRecord,
  findUserByEmail,
  getStaffRow as findStaffRow,
  getUserById,
  isMemoryBackend,
  listClientRows,
  listPlanRows,
  listStaffRows,
  transferClientNutritionist,
  updateUserRecord,
} from '../repo.js';

/**
 * Gestão de contas da equipe (nutricionistas e superadmins).
 * Todas as rotas exigem uma sessão de superadmin (papel "admin").
 */
const router = Router();
router.use(requireAuth, requireSuperadmin);

const STAFF_ROLES = ['admin', 'nutritionist'];

/**
 * As contas agora vivem diretamente no Cloud Firestore (é o banco principal),
 * então a gravação já está persistida quando a resposta é montada. O campo
 * `firestore` continua no contrato para o painel da equipe.
 */
function firestoreStatus(id) {
  if (isMemoryBackend()) {
    return {
      synced: false,
      skipped: true,
      uid: String(id),
      reason: 'Armazenamento em memória (sem Firestore).',
    };
  }
  return { synced: true, passwordSynced: true, uid: String(id) };
}

const emailSchema = z
  .string()
  .trim()
  .email('Informe um e-mail válido.')
  .transform((value) => value.toLowerCase());
const nameSchema = z
  .string()
  .trim()
  .min(3, 'Informe o nome completo (mínimo de 3 caracteres).')
  .max(120, 'Nome muito longo.');
const passwordSchema = z
  .string()
  .min(6, 'A senha precisa ter pelo menos 6 caracteres.')
  .max(128, 'A senha pode ter no máximo 128 caracteres.');

const createStaffSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
  role: z.enum(['nutritionist', 'admin'], { message: 'Papel inválido.' }).optional(),
});

const updateStaffSchema = z.object({
  name: nameSchema,
  email: emailSchema,
});

const resetPasswordSchema = z.object({
  password: passwordSchema,
});

// Lista as contas da equipe (superadmins primeiro, depois nutricionistas)
router.get('/', async (_req, res) => {
  const staff = await listStaffRows();
  res.json({ staff });
});

// Cria uma conta de nutricionista (ou de superadmin, se role = 'admin')
router.post('/', async (req, res) => {
  const data = parseBody(createStaffSchema, req, res);
  if (!data) return;

  const existing = await findUserByEmail(data.email);
  if (existing) {
    return res.status(409).json({ error: 'Já existe uma conta com este e-mail.' });
  }

  const role = data.role || 'nutritionist';
  const staffCount = (await listStaffRows()).length;
  const color = AVATAR_COLORS[(staffCount + 1) % AVATAR_COLORS.length];
  const passwordHash = bcrypt.hashSync(data.password, 10);

  const created = await createUserRecord({
    name: data.name,
    email: data.email,
    passwordHash,
    role,
    avatarColor: color,
  });

  const staff = await findStaffRow(created.id);
  res.status(201).json({ staff, firestore: firestoreStatus(staff.id) });
});

// Atualiza nome e e-mail de uma conta da equipe
router.put('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Conta inválida.' });
  const target = await getUserById(id);
  if (!target || !STAFF_ROLES.includes(target.role)) {
    return res.status(404).json({ error: 'Conta não encontrada.' });
  }
  if (target.role === 'admin' && target.id !== req.user.id) {
    return res.status(403).json({ error: 'Contas de superadmin não podem ser alteradas por aqui.' });
  }

  const data = parseBody(updateStaffSchema, req, res);
  if (!data) return;

  const emailOwner = await findUserByEmail(data.email);
  if (emailOwner && emailOwner.id !== id) {
    return res.status(409).json({ error: 'Já existe uma conta com este e-mail.' });
  }

  await updateUserRecord(id, { name: data.name, email: data.email });
  res.json({ staff: await findStaffRow(id), firestore: firestoreStatus(id) });
});

// Redefine a senha de acesso de uma conta da equipe
router.post('/:id/password', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Conta inválida.' });
  const target = await getUserById(id);
  if (!target || !STAFF_ROLES.includes(target.role)) {
    return res.status(404).json({ error: 'Conta não encontrada.' });
  }
  if (target.role === 'admin' && target.id !== req.user.id) {
    return res.status(403).json({ error: 'Contas de superadmin não podem ser alteradas por aqui.' });
  }

  const data = parseBody(resetPasswordSchema, req, res);
  if (!data) return;

  await updateUserRecord(id, { passwordHash: bcrypt.hashSync(data.password, 10) });
  res.json({ ok: true, firestore: firestoreStatus(id) });
});

// Exclui uma conta de nutricionista sem pacientes nem cardápios vinculados
router.delete('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Conta inválida.' });
  const target = await getUserById(id);
  if (!target || !STAFF_ROLES.includes(target.role)) {
    return res.status(404).json({ error: 'Conta não encontrada.' });
  }
  if (target.role === 'admin') {
    return res.status(403).json({ error: 'Contas de superadmin não podem ser excluídas por aqui.' });
  }

  const staffRow = await findStaffRow(id);
  const clientsCount = staffRow?.clientsCount ?? 0;
  if (clientsCount > 0) {
    return res.status(409).json({
      error: `Esta nutricionista ainda tem ${clientsCount} paciente(s). Transfira-os antes de excluir a conta.`,
    });
  }
  const plans = await listPlanRows(null, id, false);
  if (plans.length > 0) {
    return res.status(409).json({
      error: 'Esta nutricionista ainda é responsável por cardápios. Exclua ou transfira esses cardápios antes.',
    });
  }

  await deleteUserRecord(id);
  res.json({ ok: true, id, firestore: firestoreStatus(id) });
});

export default router;
