import jwt from 'jsonwebtoken';
import { db } from './db.js';
import { getUserById, mapUser } from './helpers.js';

const JWT_SECRET = process.env.JWT_SECRET || 'nutriplano-dev-secret-change-me';
const JWT_EXPIRES_IN = '7d';

export function signToken(user) {
  return jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Não autenticado.' });
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = getUserById(payload.sub);
    if (!user) return res.status(401).json({ error: 'Sessão inválida.' });
    req.user = user;
    return next();
  } catch {
    return res.status(401).json({ error: 'Sessão expirada. Entre novamente.' });
  }
}

export function requireStaff(req, res, next) {
  if (!req.user || !['admin', 'nutritionist'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Acesso restrito a nutricionistas.' });
  }
  return next();
}

/** Só o superadmin (papel "admin") pode gerenciar contas da equipe. */
export function requireSuperadmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Acesso restrito ao superadmin.' });
  }
  return next();
}

export function canAccessClient(user, clientRow) {
  if (!user || !clientRow) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'nutritionist') return clientRow.nutritionistId === user.id;
  if (user.role === 'client') return clientRow.userId === user.id;
  return false;
}

export function canEditClient(user, clientRow) {
  if (!user || !clientRow) return false;
  if (user.role === 'admin') return true;
  return user.role === 'nutritionist' && clientRow.nutritionistId === user.id;
}

export function clientIdForUser(user) {
  if (!user || user.role !== 'client') return null;
  const row = db.prepare('SELECT id FROM clients WHERE user_id = ?').get(user.id);
  return row?.id ?? null;
}

export function authPayload(userRow) {
  const user = mapUser(userRow);
  return { token: signToken(userRow), user, clientId: clientIdForUser(userRow) };
}
