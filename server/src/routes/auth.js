import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db } from '../db.js';
import { authPayload, clientIdForUser, requireAuth } from '../auth.js';
import { mapUser } from '../helpers.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().trim().email('Informe um e-mail válido.'),
  password: z.string().min(1, 'Informe sua senha.'),
});

router.post('/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados inválidos.' });
  }
  const email = parsed.data.email.toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(email);
  if (!user || !bcrypt.compareSync(parsed.data.password, user.password_hash)) {
    return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
  }
  return res.json(authPayload(user));
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: mapUser(req.user), clientId: clientIdForUser(req.user) });
});

export default router;
