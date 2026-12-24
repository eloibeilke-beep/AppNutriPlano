#!/usr/bin/env node
/**
 * Importa as contas de demonstração do NutriPlano para o Firebase Authentication,
 * usando como UID o mesmo ID dos documentos em users/{uid} do Firestore
 * (u_admin, u_nutri, u_ana, u_carlos, u_juliana, u_rafael, u_fernanda).
 *
 * Pré-requisito: o Firebase Authentication precisa estar iniciado no Console
 * (Console > Authentication > Começar). Em projetos no plano Spark a API não
 * permite iniciar o Auth por script (retorna BILLING_NOT_ENABLED).
 *
 * Uso:
 *   npm run firebase:auth-import               # cria as contas que faltam
 *   npm run firebase:auth-import -- --dry-run  # só mostra o que será feito
 *   npm run firebase:auth-import -- --update   # também reenvia as senhas das contas existentes
 *
 * Senhas (contas de demonstração, iguais às do SQLite):
 *   admin@nutriplano.app  -> ADMIN_PASSWORD (padrão: admin123)
 *   nutri@nutriplano.app  -> nutri123
 *   pacientes             -> cliente123
 */

import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

import { buildUserIds } from './firebase-seed.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const PROJECT_ID = readOption('--project') || process.env.FIREBASE_PROJECT_ID || 'appnutriplano';
const DB_OPTION = readOption('--db');
const DB_FILE = DB_OPTION ? path.resolve(DB_OPTION) : path.join(repoRoot, 'server', 'data', 'nutriplano.db');
const DRY_RUN = process.argv.includes('--dry-run');
const UPDATE_EXISTING = process.argv.includes('--update');
const ADMIN_EMAIL = 'admin@nutriplano.app';
const ADMIN_NAME = 'Administrador NutriPlano';
const ADMIN_PASSWORD = readOption('--admin-password') || process.env.ADMIN_PASSWORD || 'admin123';

// SCRYPT padrão aceito pelo Identity Platform (mesmo formato do firebase auth:import).
const SCRYPT = {
  hashAlgorithm: 'STANDARD_SCRYPT',
  cpuMemCost: 14, // N = 2^14
  blockSize: 8, // r
  parallelization: 1, // p
  dkLen: 64,
};

function readOption(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  return process.argv[index + 1] ?? null;
}

function loadAccounts() {
  if (!fs.existsSync(DB_FILE)) {
    console.error(`Banco SQLite não encontrado em ${DB_FILE}. Rode "npm run seed" antes.`);
    process.exit(1);
  }
  const db = new Database(DB_FILE, { readonly: true });
  let rows;
  try {
    rows = db.prepare('SELECT id, name, email, role FROM users ORDER BY id').all();
  } finally {
    db.close();
  }

  const userIds = buildUserIds(rows);
  const accounts = rows.map((user) => ({
    uid: userIds.get(user.id),
    name: user.name,
    email: user.email,
    role: user.role,
    password:
      user.role === 'admin' ? ADMIN_PASSWORD : user.role === 'nutritionist' ? 'nutri123' : 'cliente123',
  }));

  if (!accounts.some((account) => account.email.toLowerCase() === ADMIN_EMAIL)) {
    accounts.push({
      uid: 'u_admin',
      name: ADMIN_NAME,
      email: ADMIN_EMAIL,
      role: 'admin',
      password: ADMIN_PASSWORD,
    });
  }
  return accounts;
}

function getAccessToken() {
  const fromEnv = process.env.FIREBASE_ACCESS_TOKEN || process.env.GOOGLE_OAUTH_ACCESS_TOKEN;
  if (fromEnv) return fromEnv.trim();
  try {
    const output = execSync('gcloud auth print-access-token', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    const token = output.split(/\s+/).filter(Boolean).pop();
    if (!token) throw new Error('token vazio');
    return token;
  } catch {
    console.error(
      'Não foi possível obter um token do Google.\n' +
        'Rode "gcloud auth login" ou defina FIREBASE_ACCESS_TOKEN com um token OAuth válido.',
    );
    process.exit(1);
  }
}

function makeHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    'x-goog-user-project': PROJECT_ID,
    'Content-Type': 'application/json',
  };
}

async function readJson(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

function scryptFields(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, SCRYPT.dkLen, {
    N: 2 ** SCRYPT.cpuMemCost,
    r: SCRYPT.blockSize,
    p: SCRYPT.parallelization,
    maxmem: 256 * 1024 * 1024,
  });
  return {
    saltB64: salt.toString('base64'),
    hashB64: hash.toString('base64'),
  };
}

async function queryAccounts(token) {
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts:query`,
    { method: 'POST', headers: makeHeaders(token), body: '{}' },
  );
  const json = await readJson(response);
  if (!response.ok) {
    return { ok: false, status: response.status, error: json?.error ?? json };
  }
  return { ok: true, users: json.userInfo ?? [] };
}

function buildUploadBody(accounts) {
  return {
    hashAlgorithm: SCRYPT.hashAlgorithm,
    cpuMemCost: SCRYPT.cpuMemCost,
    blockSize: SCRYPT.blockSize,
    parallelization: SCRYPT.parallelization,
    dkLen: SCRYPT.dkLen,
    users: accounts.map((account) => {
      const { saltB64, hashB64 } = scryptFields(account.password);
      return {
        localId: account.uid,
        email: account.email,
        displayName: account.name,
        emailVerified: true,
        passwordHash: hashB64,
        salt: saltB64,
      };
    }),
  };
}

async function uploadAccounts(token, accounts, { legacy = false } = {}) {
  const body = buildUploadBody(accounts);
  const url = legacy
    ? 'https://www.googleapis.com/identitytoolkit/v3/relyingparty/uploadAccount'
    : `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts:batchCreate`;
  if (legacy) body.targetProjectId = PROJECT_ID;

  const response = await fetch(url, {
    method: 'POST',
    headers: makeHeaders(token),
    body: JSON.stringify(body),
  });
  const json = await readJson(response);
  return { ok: response.ok, status: response.status, json };
}

async function importAccounts(token, accounts, label) {
  console.log(`\nCriando ${accounts.length} conta(s) (${label})...`);
  let result = await uploadAccounts(token, accounts);
  if (!result.ok) {
    // Projetos no Firebase Auth "clássico" podem responder 404/403 na API v1;
    // o endpoint legado usado pelo `firebase auth:import` costuma funcionar.
    const message = JSON.stringify(result.json?.error ?? result.json);
    if (result.status === 404 || /CONFIGURATION_NOT_FOUND|BILLING|PERMISSION_DENIED|not found/i.test(message)) {
      console.log(`  API v1 respondeu ${result.status}; tentando endpoint legado...`);
      result = await uploadAccounts(token, accounts, { legacy: true });
    }
  }
  if (!result.ok) {
    throw new Error(`Falha ao importar contas (${result.status}): ${JSON.stringify(result.json)}`);
  }

  const errors = result.json?.error ?? [];
  if (errors.length > 0) {
    for (const item of errors) {
      const account = accounts[item.index];
      console.error(`  ERRO em ${account?.email ?? item.index}: ${item.message}`);
    }
    throw new Error(`${errors.length} conta(s) não foram importadas.`);
  }
  console.log(`  ${accounts.length} conta(s) criada(s) com sucesso.`);
}

async function main() {
  const accounts = loadAccounts();

  console.log(`Projeto Firebase: ${PROJECT_ID}`);
  console.log(`Senhas: admin=${ADMIN_PASSWORD === 'admin123' ? 'admin123 (padrão)' : '(definida por variável)'}, nutricionista=nutri123, pacientes=cliente123`);
  console.log('\nContas que serão garantidas no Firebase Authentication:');
  for (const account of accounts) {
    console.log(`  ${account.uid.padEnd(12)} ${account.email.padEnd(26)} ${account.role.padEnd(13)} ${account.name}`);
  }

  if (DRY_RUN) {
    console.log('\n--dry-run: nada foi alterado.');
    return;
  }

  const token = getAccessToken();

  // Confirma se o Authentication já foi iniciado no projeto.
  const configResponse = await fetch(
    `https://identitytoolkit.googleapis.com/v2/projects/${PROJECT_ID}/config`,
    { headers: makeHeaders(token) },
  );
  if (configResponse.status === 404) {
    console.error(
      '\nO Firebase Authentication ainda não foi iniciado neste projeto (CONFIGURATION_NOT_FOUND).\n' +
        'No plano Spark, inicie pelo Console:\n' +
        `  https://console.firebase.google.com/project/${PROJECT_ID}/authentication\n` +
        'Clique em "Começar", ative E-mail/senha e rode este comando de novo.',
    );
    process.exit(1);
  }
  if (!configResponse.ok) {
    const json = await readJson(configResponse);
    console.error(`Não foi possível ler a configuração do Auth (${configResponse.status}): ${JSON.stringify(json)}`);
    process.exit(1);
  }
  const config = await readJson(configResponse);
  const emailEnabled = config?.signIn?.email?.enabled !== false;
  console.log(`\nAuthentication ativo. Login por e-mail/senha: ${emailEnabled ? 'habilitado' : 'DESABILITADO'}.`);
  if (!emailEnabled) {
    console.warn('  Ative "E-mail/senha" no Console > Authentication > Sign-in method para os logins funcionarem.');
  }

  const existingResult = await queryAccounts(token);
  if (!existingResult.ok) {
    throw new Error(`Não foi possível listar as contas existentes: ${JSON.stringify(existingResult.error)}`);
  }
  const existingById = new Map(existingResult.users.map((user) => [user.localId, user]));
  const existingByEmail = new Map(existingResult.users.map((user) => [String(user.email ?? '').toLowerCase(), user]));

  const toCreate = [];
  const toUpdate = [];
  for (const account of accounts) {
    const byUid = existingById.get(account.uid);
    if (byUid) {
      if (UPDATE_EXISTING) toUpdate.push(account);
      else console.log(`  já existe: ${account.uid} (${account.email})`);
      continue;
    }
    const byEmail = existingByEmail.get(account.email.toLowerCase());
    if (byEmail && byEmail.localId !== account.uid) {
      throw new Error(
        `O e-mail ${account.email} já existe no Auth com UID ${byEmail.localId}, diferente de ${account.uid}. ` +
          'Ajuste manualmente antes de continuar.',
      );
    }
    toCreate.push(account);
  }

  if (toCreate.length > 0) await importAccounts(token, toCreate, 'novas');
  if (toUpdate.length > 0) {
    console.log(`\n--update: redefinindo senha de ${toUpdate.length} conta(s) existente(s)...`);
    for (const account of toUpdate) {
      const { saltB64, hashB64 } = scryptFields(account.password);
      const response = await fetch(
        `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts:update`,
        {
          method: 'POST',
          headers: makeHeaders(token),
          body: JSON.stringify({
            localId: account.uid,
            passwordHash: hashB64,
            salt: saltB64,
            hashAlgorithm: SCRYPT.hashAlgorithm,
            cpuMemCost: SCRYPT.cpuMemCost,
            blockSize: SCRYPT.blockSize,
            parallelization: SCRYPT.parallelization,
            dkLen: SCRYPT.dkLen,
          }),
        },
      );
      if (!response.ok) {
        const json = await readJson(response);
        throw new Error(`Falha ao atualizar ${account.email} (${response.status}): ${JSON.stringify(json)}`);
      }
      console.log(`  senha atualizada: ${account.email}`);
    }
  }

  // Verificação final: todas as contas existem com o UID esperado?
  const after = await queryAccounts(token);
  if (!after.ok) throw new Error(`Falha na verificação: ${JSON.stringify(after.error)}`);
  const afterById = new Map(after.users.map((user) => [user.localId, user]));
  const missing = accounts.filter((account) => !afterById.has(account.uid));
  if (missing.length > 0) {
    console.error('Contas ausentes após a importação:', missing.map((a) => a.email).join(', '));
    process.exit(1);
  }

  console.log(`\nVerificação OK: ${accounts.length} conta(s) no Firebase Authentication:`);
  for (const account of accounts) {
    const user = afterById.get(account.uid);
    console.log(`  ${user.localId.padEnd(12)} ${String(user.email).padEnd(26)} ${account.role}`);
  }
  console.log('\nImportação concluída.');
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isDirectRun) {
  await main();
}
