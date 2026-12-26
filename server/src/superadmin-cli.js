#!/usr/bin/env node
/**
 * Cria uma conta de superadmin ou atualiza a existente (nome, senha e papel).
 *
 * Uso:
 *   npm run superadmin
 *   npm run superadmin -- --name "Dra. Ana" --email admin@nutriplano.app --password "minhaSenhaForte"
 *
 * Sem argumentos, usa SUPERADMIN_NAME / SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD
 * (ou os padrões de demonstração: Administrador NutriPlano / admin@nutriplano.app / admin123).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(serverRoot, '..');

for (const envFile of [path.join(repoRoot, '.env'), path.join(serverRoot, '.env')]) {
  if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envFile);
    } catch (error) {
      console.warn(`[env] não foi possível carregar ${envFile}:`, error.message);
    }
  }
}

function readOption(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}

const { DEFAULT_SUPERADMIN, saveSuperadmin } = await import('./superadmin.js');
const { isMemoryBackend } = await import('./store.js');

const name = (readOption('--name') || process.env.SUPERADMIN_NAME || DEFAULT_SUPERADMIN.name).trim();
const email = (readOption('--email') || process.env.SUPERADMIN_EMAIL || DEFAULT_SUPERADMIN.email)
  .trim()
  .toLowerCase();
const password = readOption('--password') || process.env.SUPERADMIN_PASSWORD || DEFAULT_SUPERADMIN.password;

if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error(`E-mail inválido: ${email}`);
  process.exit(1);
}
if (password.length < 6) {
  console.error('A senha precisa ter pelo menos 6 caracteres.');
  process.exit(1);
}

const result = await saveSuperadmin({ name, email, password });
console.log(`Backend: ${isMemoryBackend() ? 'memória' : 'Firestore'}`);
console.log(
  result.created
    ? `Conta superadmin criada: ${result.name} <${result.email}> (papel admin)`
    : `Conta superadmin atualizada: ${result.name} <${result.email}> (papel admin, nova senha aplicada)`,
);
