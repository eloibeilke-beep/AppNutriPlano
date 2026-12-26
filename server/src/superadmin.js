import bcrypt from 'bcryptjs';
import {
  createUserRecord,
  findUserByEmail,
  listUsers,
  updateUserRecord,
} from './repo.js';

/**
 * Conta de superadmin (papel "admin"): é o nível mais alto do sistema e o único
 * que pode criar e gerenciar contas de nutricionistas (papel "nutritionist").
 *
 * O e-mail/senha/nome padrão podem ser sobrescritos por variáveis de ambiente
 * (SUPERADMIN_NAME, SUPERADMIN_EMAIL, SUPERADMIN_PASSWORD) antes da primeira
 * criação. Depois disso, use `npm run superadmin -- --email ... --password ...`
 * para criar outra conta ou redefinir a senha.
 */
export const DEFAULT_SUPERADMIN = {
  name: 'Administrador NutriPlano',
  email: 'admin@nutriplano.app',
  password: 'admin123',
  avatarColor: 'orange',
};

export function superadminFromEnv() {
  return {
    name: (process.env.SUPERADMIN_NAME || DEFAULT_SUPERADMIN.name).trim(),
    email: (process.env.SUPERADMIN_EMAIL || DEFAULT_SUPERADMIN.email).trim().toLowerCase(),
    password: process.env.SUPERADMIN_PASSWORD || DEFAULT_SUPERADMIN.password,
  };
}

async function insertSuperadmin({ name, email, password }) {
  const passwordHash = bcrypt.hashSync(password, 10);
  const created = await createUserRecord({
    name,
    email,
    passwordHash,
    role: 'admin',
    avatarColor: DEFAULT_SUPERADMIN.avatarColor,
  });
  return {
    id: created.id,
    name,
    email,
    role: 'admin',
    avatarColor: DEFAULT_SUPERADMIN.avatarColor,
    createdAt: created.createdAt,
  };
}

/**
 * Garante que exista ao menos uma conta com papel "admin".
 * - Se já existir, não altera nada (idempotente).
 * - Se não existir, cria a conta padrão (ou com os dados de ambiente).
 */
export async function ensureSuperadmin() {
  const users = await listUsers();
  const existing = users.find((user) => user.role === 'admin');
  if (existing) return { created: false, id: existing.id, name: existing.name, email: existing.email };

  const config = superadminFromEnv();
  const emailOwner = await findUserByEmail(config.email);
  if (emailOwner) {
    // O e-mail configurado já pertence a outra conta: promove a conta existente.
    await updateUserRecord(emailOwner.id, { role: 'admin' });
    return {
      created: false,
      promoted: true,
      id: emailOwner.id,
      name: emailOwner.name,
      email: config.email,
    };
  }

  const created = await insertSuperadmin(config);
  return { created: true, ...created };
}

/**
 * Cria uma conta de superadmin ou atualiza a existente com o mesmo e-mail
 * (nome, senha e papel). Usado pelo comando `npm run superadmin`.
 */
export async function saveSuperadmin({ name, email, password }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const existing = await findUserByEmail(normalizedEmail);
  const passwordHash = bcrypt.hashSync(password, 10);

  if (existing) {
    await updateUserRecord(existing.id, {
      name,
      email: normalizedEmail,
      passwordHash,
      role: 'admin',
    });
    return { created: false, id: existing.id, name, email: normalizedEmail, role: 'admin' };
  }

  const created = await insertSuperadmin({ name, email: normalizedEmail, password });
  return { created: true, ...created };
}
