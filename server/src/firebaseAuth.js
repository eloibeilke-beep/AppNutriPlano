import { execSync } from 'node:child_process';
import fs from 'node:fs';
import jwt from 'jsonwebtoken';

/**
 * Obtém um token OAuth com escopo do Cloud Firestore para a API REST.
 *
 * Ordem de preferência:
 *  1. FIREBASE_ACCESS_TOKEN / GOOGLE_OAUTH_ACCESS_TOKEN (token pronto, ex.: local)
 *  2. Conta de serviço (funciona no Render e em qualquer servidor):
 *       FIREBASE_SERVICE_ACCOUNT_JSON / FIREBASE_SERVICE_ACCOUNT / GOOGLE_SERVICE_ACCOUNT_JSON
 *       (JSON em texto ou base64) ou GOOGLE_APPLICATION_CREDENTIALS (caminho do arquivo)
 *  3. gcloud CLI (`gcloud auth print-access-token`), apenas para desenvolvimento local
 */

const FIRESTORE_SCOPE = 'https://www.googleapis.com/auth/datastore';
const REQUEST_TIMEOUT_MS = 8000;

let cachedToken = null; // { token, expiresAt }

export function clearFirestoreTokenCache() {
  cachedToken = null;
}

function readServiceAccount() {
  const rawCandidates = [
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
    process.env.FIREBASE_SERVICE_ACCOUNT,
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
  ];
  let raw = rawCandidates.find((value) => value && value.trim());
  if (!raw && process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    const file = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    if (fs.existsSync(file)) raw = fs.readFileSync(file, 'utf8');
  }
  if (!raw) return null;

  raw = raw.trim();
  if (!raw.startsWith('{')) {
    const decoded = Buffer.from(raw, 'base64').toString('utf8').trim();
    if (decoded.startsWith('{')) raw = decoded;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON inválido: esperado o JSON da conta de serviço.');
  }
  if (!parsed?.client_email || !parsed?.private_key) {
    throw new Error('Conta de serviço do Firebase incompleta: faltam client_email/private_key.');
  }
  return parsed;
}

async function exchangeServiceAccountToken(serviceAccount) {
  const tokenUri = serviceAccount.token_uri || 'https://oauth2.googleapis.com/token';
  const now = Math.floor(Date.now() / 1000);
  const assertion = jwt.sign(
    {
      iss: serviceAccount.client_email,
      scope: FIRESTORE_SCOPE,
      aud: tokenUri,
      iat: now,
      exp: now + 3600,
    },
    serviceAccount.private_key,
    { algorithm: 'RS256' },
  );

  const response = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.access_token) {
    const detail = payload?.error_description || payload?.error || 'resposta inválida do Google';
    throw new Error(`Falha ao autenticar a conta de serviço do Firebase (${response.status}): ${detail}`);
  }
  const expiresIn = Number(payload.expires_in) || 3600;
  return {
    token: payload.access_token,
    expiresAt: Date.now() + Math.max(60, expiresIn - 120) * 1000,
  };
}

export async function getFirestoreAccessToken({ forceRefresh = false } = {}) {
  const staticToken = (process.env.FIREBASE_ACCESS_TOKEN || process.env.GOOGLE_OAUTH_ACCESS_TOKEN || '').trim();
  if (staticToken) return staticToken;

  if (!forceRefresh && cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.token;
  }

  const serviceAccount = readServiceAccount();
  if (serviceAccount) {
    cachedToken = await exchangeServiceAccountToken(serviceAccount);
    return cachedToken.token;
  }

  try {
    const output = execSync('gcloud auth print-access-token', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 10000,
    }).trim();
    const token = output.split(/\s+/).filter(Boolean).pop();
    if (!token) throw new Error('token vazio');
    cachedToken = { token, expiresAt: Date.now() + 10 * 60 * 1000 };
    return token;
  } catch {
    throw new Error(
      'Credenciais do Firebase não configuradas. Defina FIREBASE_SERVICE_ACCOUNT_JSON (JSON da conta de serviço), ' +
        'FIREBASE_ACCESS_TOKEN ou faça login com "gcloud auth login".',
    );
  }
}
