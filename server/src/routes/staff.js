import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db, nowISO } from '../db.js';
import { requireAuth, requireSuperadmin } from '../auth.js';
import { AVATAR_COLORS, getUserById } from '../helpers.js';
import { parseBody, parseId } from '../validate.js';
import {
  deleteUserFromFirestore,
  fetchUserPasswordEncrypted,
  resolveUserUid,
  syncUserToFirestore,
} from '../firestore.js';

/**
 * Gestão de contas da equipe (nutricionistas e superadmins).
 * Todas as rotas exigem uma sessão de superadmin (papel "admin").
 */
const router = Router();
router.use(requireAuth, requireSuperadmin);

const STAFF_ROLES = ['admin', 'nutritionist'];

const STAFF_SELECT = `
  SELECT u.id, u.name, u.email, u.role, u.avatar_color AS avatarColor, u.created_at AS createdAt,
         (SELECT COUNT(*) FROM clients c WHERE c.nutritionist_id = u.id) AS clientsCount,
         (SELECT COUNT(*) FROM plans p WHERE p.nutritionist_id = u.id AND p.status = 'active') AS activePlansCount
  FROM users u
`;

function getStaffRow(id) {
  return (
    db
      .prepare(`${STAFF_SELECT} WHERE u.id = ? AND u.role IN ('admin', 'nutritionist')`)
      .get(id) ?? null
  );
}

// Lista mínima (id + e-mail) usada para manter os UIDs do Firestore iguais aos do seed.
function usersForUid() {
  return db.prepare('SELECT id, email FROM users ORDER BY id').all();
}

function rawUserById(id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) ?? null;
}

function logFirestoreFailure(action, email, status) {
  if (!status.synced && !status.skipped) {
    console.warn(`[firestore] falha ao ${action} ${email}: ${status.error}`);
  }
  if (status.passwordError) {
    console.warn(`[firestore] senha não sincronizada para ${email}: ${status.passwordError}`);
  }
}

async function syncStaffUser(id, options = {}) {
  const userRow = rawUserById(id);
  if (!userRow) {
    return { synced: false, error: 'Conta não encontrada no banco local.' };
  }
  const status = await syncUserToFirestore(userRow, usersForUid(), options);
  logFirestoreFailure('sincronizar', userRow.email, status);
  return status;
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
router.get('/', (_req, res) => {
  const staff = db
    .prepare(
      `${STAFF_SELECT} WHERE u.role IN ('admin', 'nutritionist')
       ORDER BY CASE u.role WHEN 'admin' THEN 0 ELSE 1 END, u.name COLLATE NOCASE, u.id`,
    )
    .all();
  res.json({ staff });
});

// Cria uma conta de nutricionista (ou de superadmin, se role = 'admin')
router.post('/', async (req, res) => {
  const data = parseBody(createStaffSchema, req, res);
  if (!data) return;

  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(data.email);
  if (existing) {
    return res.status(409).json({ error: 'Já existe uma conta com este e-mail.' });
  }

  const role = data.role || 'nutritionist';
  const now = nowISO();
  const staffCount = db
    .prepare("SELECT COUNT(*) AS total FROM users WHERE role IN ('admin', 'nutritionist')")
    .get().total;
  const color = AVATAR_COLORS[(staffCount + 1) % AVATAR_COLORS.length];
  const passwordHash = bcrypt.hashSync(data.password, 10);

  const result = db
    .prepare(
      `INSERT INTO users (name, email, password_hash, role, avatar_color, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(data.name, data.email, passwordHash, role, color, now);

  const staff = getStaffRow(Number(result.lastInsertRowid));
  const firestore = await syncStaffUser(staff.id, { password: data.password });
  res.status(201).json({ staff, firestore });
});

// Atualiza nome e e-mail de uma conta da equipe
router.put('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Conta inválida.' });
  const target = getUserById(id);
  if (!target || !STAFF_ROLES.includes(target.role)) {
    return res.status(404).json({ error: 'Conta não encontrada.' });
  }
  if (target.role === 'admin' && target.id !== req.user.id) {
    return res.status(403).json({ error: 'Contas de superadmin não podem ser alteradas por aqui.' });
  }

  const data = parseBody(updateStaffSchema, req, res);
  if (!data) return;

  const emailOwner = db
    .prepare('SELECT id FROM users WHERE lower(email) = ? AND id != ?')
    .get(data.email, id);
  if (emailOwner) return res.status(409).json({ error: 'Já existe uma conta com este e-mail.' });

  // Trocar o e-mail pode mudar o UID no Firestore; guarda o UID antigo para limpar depois.
  const previousUid = resolveUserUid(rawUserById(id), usersForUid());

  db.prepare('UPDATE users SET name = ?, email = ? WHERE id = ?').run(data.name, data.email, id);

  const newUser = rawUserById(id);
  const newUid = resolveUserUid(newUser, usersForUid());
  let firestore;

  if (newUid === previousUid) {
    // updateMask nos campos de perfil preserva o passwordEncrypted já gravado.
    firestore = await syncStaffUser(id, { partial: true });
  } else {
    // Leva o passwordEncrypted do UID antigo para o novo documento antes de removê-lo.
    const oldSecret = await fetchUserPasswordEncrypted(previousUid);
    if (oldSecret.error) {
      const profile = await syncStaffUser(id, { partial: true });
      firestore = {
        ...profile,
        synced: false,
        error:
          `Novo UID sincronizado, mas não foi possível ler a senha criptografada do UID antigo (${previousUid}): ` +
          oldSecret.error,
      };
    } else {
      firestore = await syncStaffUser(
        id,
        oldSecret.passwordEncrypted
          ? { passwordEncrypted: oldSecret.passwordEncrypted }
          : { partial: true },
      );
      if (firestore.synced) {
        const cleanup = await deleteUserFromFirestore(previousUid);
        logFirestoreFailure('remover UID antigo', target.email, cleanup);
        if (!cleanup.synced && !cleanup.skipped) {
          firestore = {
            ...firestore,
            synced: false,
            error: `Novo documento sincronizado, mas o UID antigo (${previousUid}) não foi removido: ${cleanup.error}`,
          };
        }
      }
    }
  }
  res.json({ staff: getStaffRow(id), firestore });
});

// Redefine a senha de acesso de uma conta da equipe
router.post('/:id/password', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Conta inválida.' });
  const target = getUserById(id);
  if (!target || !STAFF_ROLES.includes(target.role)) {
    return res.status(404).json({ error: 'Conta não encontrada.' });
  }
  if (target.role === 'admin' && target.id !== req.user.id) {
    return res.status(403).json({ error: 'Contas de superadmin não podem ser alteradas por aqui.' });
  }

  const data = parseBody(resetPasswordSchema, req, res);
  if (!data) return;

  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    bcrypt.hashSync(data.password, 10),
    id,
  );

  // Atualiza o perfil e grava a nova senha criptografada no Firestore.
  const firestore = await syncStaffUser(id, { password: data.password });
  res.json({ ok: true, firestore });
});

// Exclui uma conta de nutricionista sem pacientes nem cardápios vinculados
router.delete('/:id', async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: 'Conta inválida.' });
  const target = getUserById(id);
  if (!target || !STAFF_ROLES.includes(target.role)) {
    return res.status(404).json({ error: 'Conta não encontrada.' });
  }
  if (target.role === 'admin') {
    return res.status(403).json({ error: 'Contas de superadmin não podem ser excluídas por aqui.' });
  }

  const clientsCount = db
    .prepare('SELECT COUNT(*) AS total FROM clients WHERE nutritionist_id = ?')
    .get(id).total;
  if (clientsCount > 0) {
    return res.status(409).json({
      error: `Esta nutricionista ainda tem ${clientsCount} paciente(s). Transfira-os antes de excluir a conta.`,
    });
  }
  const plansCount = db
    .prepare('SELECT COUNT(*) AS total FROM plans WHERE nutritionist_id = ?')
    .get(id).total;
  if (plansCount > 0) {
    return res.status(409).json({
      error: 'Esta nutricionista ainda é responsável por cardápios. Exclua ou transfira esses cardápios antes.',
    });
  }

  // O UID é calculado antes da exclusão para manter o mesmo documento do Firestore.
  const userRow = rawUserById(id);
  const uid = resolveUserUid(userRow, usersForUid());

  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  const firestore = await deleteUserFromFirestore(uid);
  logFirestoreFailure('excluir', target.email, firestore);
  res.json({ ok: true, id, firestore });
});

export default router;
