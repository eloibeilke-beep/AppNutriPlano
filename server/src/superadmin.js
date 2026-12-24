import bcrypt from 'bcryptjs';
import { db, nowISO } from './db.js';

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

function superadminFromEnv() {
  return {
    name: (process.env.SUPERADMIN_NAME || DEFAULT_SUPERADMIN.name).trim(),
    email: (process.env.SUPERADMIN_EMAIL || DEFAULT_SUPERADMIN.email).trim().toLowerCase(),
    password: process.env.SUPERADMIN_PASSWORD || DEFAULT_SUPERADMIN.password,
  };
}

function insertSuperadmin({ name, email, password }) {
  const now = nowISO();
  const passwordHash = bcrypt.hashSync(password, 10);
  const result = db
    .prepare(
      `INSERT INTO users (name, email, password_hash, role, avatar_color, created_at)
       VALUES (?, ?, ?, 'admin', ?, ?)`,
    )
    .run(name, email, passwordHash, DEFAULT_SUPERADMIN.avatarColor, now);
  return {
    id: Number(result.lastInsertRowid),
    name,
    email,
    role: 'admin',
    avatarColor: DEFAULT_SUPERADMIN.avatarColor,
    createdAt: now,
  };
}

/**
 * Garante que exista ao menos uma conta com papel "admin".
 * - Se já existir, não altera nada (idempotente).
 * - Se não existir, cria a conta padrão (ou com os dados de ambiente).
 */
export function ensureSuperadmin() {
  const existing = db
    .prepare("SELECT id, name, email FROM users WHERE role = 'admin' ORDER BY id LIMIT 1")
    .get();
  if (existing) return { created: false, ...existing };

  const config = superadminFromEnv();
  const emailOwner = db
    .prepare('SELECT id, name, role FROM users WHERE lower(email) = ?')
    .get(config.email);
  if (emailOwner) {
    // O e-mail configurado já pertence a outra conta: promove a conta existente.
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(emailOwner.id);
    return { created: false, promoted: true, id: emailOwner.id, name: emailOwner.name, email: config.email };
  }

  const created = insertSuperadmin(config);
  return { created: true, ...created };
}

/**
 * Cria uma conta de superadmin ou atualiza a existente com o mesmo e-mail
 * (nome, senha e papel). Usado pelo comando `npm run superadmin`.
 */
export function saveSuperadmin({ name, email, password }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(normalizedEmail);
  const passwordHash = bcrypt.hashSync(password, 10);

  if (existing) {
    db.prepare(
      `UPDATE users SET name = ?, email = ?, password_hash = ?, role = 'admin' WHERE id = ?`,
    ).run(name, normalizedEmail, passwordHash, existing.id);
    return { created: false, id: existing.id, name, email: normalizedEmail, role: 'admin' };
  }

  const created = insertSuperadmin({ name, email: normalizedEmail, password });
  return { created: true, ...created };
}
