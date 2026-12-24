import { buildUserIds } from './firebaseIds.js';
import { getFirestoreAccessToken } from './firebaseAuth.js';

/**
 * Sincronização em tempo real de documentos `users/{uid}` com o Cloud Firestore.
 *
 * O banco principal da API continua sendo o SQLite; o Firestore recebe uma cópia
 * dos perfis criados/editados/excluídos pela gestão de equipe. Falhas no Firebase
 * nunca impedem a operação local: são devolvidas no status `firestore` da resposta.
 */

const DEFAULT_PROJECT_ID = 'appnutriplano';
const REQUEST_TIMEOUT_MS = 8000;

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

async function firestoreFetch(method, path, body) {
  const projectId = firestoreProjectId();
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${path}`;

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
 * @returns {Promise<{synced: boolean, uid?: string, skipped?: boolean, reason?: string, error?: string}>}
 */
export async function syncUserToFirestore(userRow, allUsers = [userRow]) {
  const uid = resolveUserUid(userRow, allUsers);
  if (isFirestoreSyncDisabled()) {
    return {
      synced: false,
      skipped: true,
      uid,
      reason: 'Sincronização com o Firebase desativada (FIREBASE_SYNC_DISABLED).',
    };
  }

  try {
    const fields = encodeFields(buildUserDoc(uid, userRow));
    const response = await firestoreFetch('PATCH', `users/${encodeURIComponent(uid)}`, { fields });
    if (!response.ok) throw new Error(await responseError(response));
    return { synced: true, uid };
  } catch (error) {
    return { synced: false, uid, error: error?.message || String(error) };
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
