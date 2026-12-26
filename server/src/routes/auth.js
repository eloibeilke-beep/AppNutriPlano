import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { authPayload, clientIdForUser, requireAuth } from '../auth.js';
import { mapUser } from '../helpers.js';
import { findUserByEmail } from '../repo.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().trim().email('Informe um e-mail válido.'),
  password: z.string().min(1, 'Informe sua senha.'),
});

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados inválidos.' });
  }
  const email = parsed.data.email.toLowerCase();
  const user = await findUserByEmail(email);
  if (!user || !bcrypt.compareSync(parsed.data.password, user.passwordHash)) {
    return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
  }
  if (user.active === false) {
    return res.status(403).json({ error: 'Esta conta está suspensa. Entre em contato com o administrador.' });
  }
  return res.json(await authPayload(user));
});

router.get('/me', requireAuth, async (req, res) => {
  res.json({ user: mapUser(req.user), clientId: await clientIdForUser(req.user) });
});

export default router;
