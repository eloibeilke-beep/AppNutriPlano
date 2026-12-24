import { buildUserIds } from './firebaseIds.js';
import { getFirestoreAccessToken } from './firebaseAuth.js';
import { encryptPassword } from './passwordCrypto.js';

/**
 * Sincronização em tempo real de documentos `users/{uid}` com o Cloud Firestore.
 *
 * O banco principal da API continua sendo o SQLite; o Firestore recebe uma cópia
 * dos perfis criados/editados/excluídos pela gestão de equipe. Falhas no Firebase
 * nunca impedem a operação local: são devolvidas no status `firestore` da resposta.
 *
 * Quando a rota informa a senha (criação/redefinição), ela é gravada no campo
 * `passwordEncrypted` usando AES-256-GCM (veja passwordCrypto.js). Nunca é gravada
 * em texto puro no Firestore.
 */

const DEFAULT_PROJECT_ID = 'appnutriplano';
const REQUEST_TIMEOUT_MS = 8000;

// Campos de perfil de users/{uid}; a senha criptografada é opcional e fica fora desta lista.
const PROFILE_FIELD_PATHS = [
  'legacyId',
  'name',
  'email',
  'role',
  'avatarColor',
  'clientId',
  'createdAt',
];

export function firestoreProjectId() {
  return (process.env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID).trim() || DEFAULT_PROJECT_ID;
}

export function isFirestoreSyncDisabled() {
  const value = String(process.env.FIREBASE_SYNC_DISABLED || '').trim().toLowerCase();
  return value === '1' || value === 'true' || value === 'yes' || value === 'on';
}

// Mesma codificação de valores usada por scripts/firebase-seed.mjs.
function encodeValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error(`Número inválido no documento: ${value}`);
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encodeValue) } };
  if (typeof value === 'object') return { mapValue: { fields: encodeFields(value) } };
  throw new Error(`Tipo não suportado no Firestore: ${typeof value}`);
}

export function encodeFields(object) {
  const fields = {};
  for (const [key, value] of Object.entries(object)) {
    if (value === undefined) continue;
    fields[key] = encodeValue(value);
  }
  return fields;
}

/** Documento `users/{uid}` com o mesmo formato gerado pelo firebase:seed. */
export function buildUserDoc(uid, userRow) {
  return {
    legacyId: userRow.id,
    name: userRow.name,
    email: userRow.email,
    role: userRow.role,
    avatarColor: userRow.avatar_color || userRow.avatarColor || 'emerald',
    clientId: userRow.role === 'client' ? uid : null,
    createdAt: userRow.created_at || userRow.createdAt || new Date().toISOString(),
  };
}

/** UID determinístico do usuário, considerando todos os usuários para evitar colisões. */
export function resolveUserUid(userRow, allUsers = [userRow]) {
  const list = Array.isArray(allUsers) && allUsers.length > 0 ? allUsers : [userRow];
  const ids = buildUserIds(list);
  if (ids.has(userRow.id)) return ids.get(userRow.id);
  return buildUserIds([userRow]).get(userRow.id);
}

async function firestoreFetch(method, path, { body, query } = {}) {
  const projectId = firestoreProjectId();
  let url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${path}`;
  if (query) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (Array.isArray(value)) {
        for (const item of value) params.append(key, item);
      } else if (value !== undefined && value !== null) {
        params.append(key, value);
      }
    }
    const search = params.toString();
    if (search) url += `?${search}`;
  }

  const attempt = async (forceRefresh) => {
    const token = await getFirestoreAccessToken({ forceRefresh });
    return fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  };

  let response = await attempt(false);
  if (response.status === 401) response = await attempt(true);
  return response;
}

async function responseError(response) {
  const text = await response.text().catch(() => '');
  if (!text) return `Firestore respondeu ${response.status}.`;
  try {
    const parsed = JSON.parse(text);
    const message = parsed?.error?.message || text;
    return `Firestore respondeu ${response.status}: ${String(message).slice(0, 300)}`;
  } catch {
    return `Firestore respondeu ${response.status}: ${text.slice(0, 300)}`;
  }
}

/**
 * Cria ou atualiza `users/{uid}` no Firestore.
 *
 * Opções:
 *  - `password`: senha em texto que será criptografada e gravada em `passwordEncrypted`.
 *  - `passwordEncrypted`: payload já criptografado (usado ao trocar o UID/e-mail).
 *  - `partial`: atualiza apenas os campos de perfil via updateMask, preservando
 *     um `passwordEncrypted` já existente no documento.
 *
 * @returns {Promise<{synced: boolean, uid?: string, skipped?: boolean, reason?: string,
 *   error?: string, passwordSynced?: boolean, passwordError?: string}>}
 */
export async function syncUserToFirestore(userRow, allUsers = [userRow], options = {}) {
  const uid = resolveUserUid(userRow, allUsers);
  if (isFirestoreSyncDisabled()) {
    return {
      synced: false,
      skipped: true,
      uid,
      reason: 'Sincronização com o Firebase desativada (FIREBASE_SYNC_DISABLED).',
    };
  }

  const wantsPassword = typeof options.password === 'string' && options.password.length > 0;
  let passwordEncrypted =
    typeof options.passwordEncrypted === 'string' && options.passwordEncrypted.trim()
      ? options.passwordEncrypted.trim()
      : null;
  let passwordError = null;
  let passwordSynced;

  if (wantsPassword) {
    try {
      passwordEncrypted = encryptPassword(options.password);
      passwordSynced = true;
    } catch (error) {
      passwordError = error?.message || String(error);
      passwordSynced = false;
      passwordEncrypted = null;
    }
  }

  const doc = buildUserDoc(uid, userRow);
  let partial = Boolean(options.partial);

  if (passwordEncrypted) {
    doc.passwordEncrypted = passwordEncrypted;
    // Ao levar a senha para um novo UID, grava o documento completo.
    if (options.passwordEncrypted) partial = false;
  } else {
    // Sem senha criptografada (PUT de perfil ou falha ao criptografar): usa
    // updateMask para não apagar um passwordEncrypted já existente no Firestore.
    partial = true;
  }

  try {
    const fieldPaths = partial ? [...PROFILE_FIELD_PATHS, ...(passwordEncrypted ? ['passwordEncrypted'] : [])] : undefined;
    const response = await firestoreFetch('PATCH', `users/${encodeURIComponent(uid)}`, {
      body: { fields: encodeFields(doc) },
      query: fieldPaths ? { 'updateMask.fieldPaths': fieldPaths } : undefined,
    });
    if (!response.ok) throw new Error(await responseError(response));

    const status = { synced: true, uid };
    if (wantsPassword) {
      status.passwordSynced = passwordSynced;
      if (passwordError) status.passwordError = passwordError;
    }
    return status;
  } catch (error) {
    const status = { synced: false, uid, error: error?.message || String(error) };
    if (wantsPassword) {
      status.passwordSynced = false;
      if (passwordError) status.passwordError = passwordError;
    }
    return status;
  }
}

/**
 * Lê o `passwordEncrypted` atual de `users/{uid}` (para preservá-lo ao trocar o e-mail/UID).
 * `missing: true` indica documento inexistente (404), que não é erro.
 */
export async function fetchUserPasswordEncrypted(uid) {
  if (isFirestoreSyncDisabled()) {
    return { passwordEncrypted: null, skipped: true };
  }
  try {
    const response = await firestoreFetch('GET', `users/${encodeURIComponent(uid)}`);
    if (response.status === 404) return { passwordEncrypted: null, missing: true };
    if (!response.ok) throw new Error(await responseError(response));
    const doc = await response.json().catch(() => null);
    return { passwordEncrypted: doc?.fields?.passwordEncrypted?.stringValue ?? null };
  } catch (error) {
    return { passwordEncrypted: null, error: error?.message || String(error) };
  }
}

/**
 * Remove `users/{uid}` do Firestore. Documento já ausente (404) conta como sincronizado.
 * @returns {Promise<{synced: boolean, uid: string, skipped?: boolean, deleted?: boolean, reason?: string, error?: string}>}
 */
export async function deleteUserFromFirestore(uid) {
  if (isFirestoreSyncDisabled()) {
    return {
      synced: false,
      skipped: true,
      uid,
      reason: 'Sincronização com o Firebase desativada (FIREBASE_SYNC_DISABLED).',
    };
  }

  try {
    const response = await firestoreFetch('DELETE', `users/${encodeURIComponent(uid)}`);
    if (response.ok) return { synced: true, uid, deleted: true };
    if (response.status === 404) return { synced: true, uid, deleted: false };
    throw new Error(await responseError(response));
  } catch (error) {
    return { synced: false, uid, error: error?.message || String(error) };
  }
}
