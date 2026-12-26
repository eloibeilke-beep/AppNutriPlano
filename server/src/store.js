import { getFirestoreAccessToken } from './firebaseAuth.js';

/**
 * Camada de acesso a documentos usada por toda a API.
 *
 * Em produção e no desenvolvimento local, os dados vivem no Cloud Firestore
 * (API REST, autenticada com conta de serviço ou gcloud). Nos testes e quando
 * `FIREBASE_SYNC_DISABLED=1` / `DATA_BACKEND=memory` / `DB_PATH=:memory:`,
 * usamos um armazenamento em memória com exatamente a mesma interface.
 *
 * Documentos são objetos JavaScript simples (camelCase). Cada documento de
 * coleção numérica carrega o campo `id` com o ID numérico exposto pela API.
 */

const REQUEST_TIMEOUT_MS = 15000;
const QUERY_LIMIT = 10000;
const COMMIT_CHUNK_SIZE = 400;

let memoryState = createMemoryState();

function createMemoryState() {
  return {
    collections: new Map(), // collection -> Map(docId -> data)
    counters: new Map(), // collection -> last id
  };
}

function memoryCollection(name) {
  let collection = memoryState.collections.get(name);
  if (!collection) {
    collection = new Map();
    memoryState.collections.set(name, collection);
  }
  return collection;
}

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

/** Reseta o armazenamento em memória (usado pelo seed e pelos testes). */
export function resetMemoryStore() {
  memoryState = createMemoryState();
}

export function isMemoryBackend() {
  if (String(process.env.DATA_BACKEND || '').trim().toLowerCase() === 'memory') return true;
  if (process.env.DB_PATH === ':memory:') return true;
  const disabled = String(process.env.FIREBASE_SYNC_DISABLED || '').trim().toLowerCase();
  return disabled === '1' || disabled === 'true' || disabled === 'yes' || disabled === 'on';
}

function projectId() {
  return (process.env.FIREBASE_PROJECT_ID || 'appnutriplano').trim() || 'appnutriplano';
}

function documentsBaseUrl() {
  return `https://firestore.googleapis.com/v1/projects/${projectId()}/databases/(default)/documents`;
}

function documentName(collection, id) {
  return `projects/${projectId()}/databases/(default)/documents/${collection}/${id}`;
}

// ---- Codificação/decodificação REST do Firestore ----------------------------

export function encodeValue(value) {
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
  for (const [key, value] of Object.entries(object || {})) {
    if (value === undefined) continue;
    fields[key] = encodeValue(value);
  }
  return fields;
}

export function decodeValue(value) {
  if (!value || typeof value !== 'object') return null;
  if ('nullValue' in value) return null;
  if ('stringValue' in value) return value.stringValue;
  if ('booleanValue' in value) return Boolean(value.booleanValue);
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('timestampValue' in value) return value.timestampValue;
  if ('arrayValue' in value) return (value.arrayValue?.values || []).map(decodeValue);
  if ('mapValue' in value) return decodeFields(value.mapValue?.fields || {});
  return null;
}

export function decodeFields(fields) {
  const object = {};
  for (const [key, value] of Object.entries(fields || {})) {
    object[key] = decodeValue(value);
  }
  return object;
}

function decodeDocument(document) {
  const data = decodeFields(document?.fields || {});
  const docId = String(document?.name || '').split('/').pop();
  if (docId) data._docId = docId;
  return data;
}

// ---- Cliente REST -----------------------------------------------------------

async function firestoreRequest(method, path, { body, query } = {}) {
  let url = `${documentsBaseUrl()}/${path}`;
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

  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    let token;
    try {
      token = await getFirestoreAccessToken({ forceRefresh: attempt > 0 });
    } catch (error) {
      throw error;
    }
    let response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      lastError = error;
      if (attempt < 2) {
        await sleep(250 * (attempt + 1));
        continue;
      }
      throw error;
    }

    if (response.status === 401 && attempt < 1) {
      continue; // renova o token e tenta novamente
    }
    if ((response.status === 429 || response.status >= 500) && attempt < 2) {
      lastError = new Error(await errorMessage(response));
      await sleep(300 * (attempt + 1));
      continue;
    }
    return response;
  }
  throw lastError || new Error('Falha ao comunicar com o Firestore.');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function errorMessage(response) {
  const text = await response.text().catch(() => '');
  if (!text) return `Firestore respondeu ${response.status}.`;
  try {
    const parsed = JSON.parse(text);
    const message = parsed?.error?.message || text;
    return `Firestore respondeu ${response.status}: ${String(message).slice(0, 400)}`;
  } catch {
    return `Firestore respondeu ${response.status}: ${text.slice(0, 400)}`;
  }
}

async function assertOk(response, action) {
  if (response.ok) return;
  throw new Error(`${action}: ${await errorMessage(response)}`);
}

// ---- Operações de documento ------------------------------------------------

export async function getDoc(collection, id) {
  if (id === null || id === undefined) return null;
  const docId = String(id);
  if (isMemoryBackend()) {
    const data = memoryCollection(collection).get(docId);
    return data ? clone(data) : null;
  }
  const response = await firestoreRequest('GET', `${collection}/${encodeURIComponent(docId)}`);
  if (response.status === 404) return null;
  await assertOk(response, `Falha ao ler ${collection}/${docId}`);
  const document = await response.json();
  return decodeFields(document.fields || {});
}

export async function setDoc(collection, id, data) {
  const docId = String(id);
  const payload = clone(data);
  if (isMemoryBackend()) {
    memoryCollection(collection).set(docId, payload);
    return;
  }
  const response = await firestoreRequest('PATCH', `${collection}/${encodeURIComponent(docId)}`, {
    body: { fields: encodeFields(data) },
  });
  await assertOk(response, `Falha ao gravar ${collection}/${docId}`);
}

function definedEntries(data) {
  return Object.entries(data || {}).filter(([, value]) => value !== undefined);
}

export async function updateDoc(collection, id, patch) {
  const docId = String(id);
  const entries = definedEntries(patch);
  if (isMemoryBackend()) {
    const collectionMap = memoryCollection(collection);
    const current = collectionMap.get(docId);
    if (!current) return false;
    const next = clone(current);
    for (const [key, value] of entries) next[key] = clone(value);
    collectionMap.set(docId, next);
    return true;
  }
  if (entries.length === 0) return true;
  const body = { fields: encodeFields(Object.fromEntries(entries)) };
  const response = await firestoreRequest('PATCH', `${collection}/${encodeURIComponent(docId)}`, {
    body,
    query: { 'updateMask.fieldPaths': entries.map(([key]) => key) },
  });
  if (response.status === 404) return false;
  await assertOk(response, `Falha ao atualizar ${collection}/${docId}`);
  return true;
}

export async function deleteDoc(collection, id) {
  const docId = String(id);
  if (isMemoryBackend()) {
    memoryCollection(collection).delete(docId);
    return;
  }
  const response = await firestoreRequest('DELETE', `${collection}/${encodeURIComponent(docId)}`);
  if (response.status === 404) return;
  await assertOk(response, `Falha ao excluir ${collection}/${docId}`);
}

// ---- Consultas --------------------------------------------------------------

/**
 * Lista documentos de uma coleção, opcionalmente filtrando por igualdade em um
 * único campo (índice de campo único automático do Firestore; os demais
 * filtros/ordenações são feitos em memória pelo repositório).
 * Retorna `[{ ...campos, _docId }]`.
 */
export async function queryCollection(collection, where = null) {
  if (isMemoryBackend()) {
    const rows = [];
    for (const [docId, data] of memoryCollection(collection).entries()) {
      if (where && data[where.field] !== where.value) continue;
      rows.push({ ...clone(data), _docId: docId });
    }
    return rows;
  }

  const structuredQuery = {
    from: [{ collectionId: collection }],
    limit: QUERY_LIMIT,
  };
  if (where) {
    structuredQuery.where = {
      fieldFilter: {
        field: { fieldPath: where.field },
        op: 'EQUAL',
        value: encodeValue(where.value),
      },
    };
  }
  const response = await firestoreRequest('POST', ':runQuery', {
    body: { structuredQuery },
  });
  await assertOk(response, `Falha ao consultar ${collection}`);
  const rows = await response.json();
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((entry) => entry && entry.document)
    .map((entry) => decodeDocument(entry.document));
}

// ---- IDs e escritas em lote -------------------------------------------------

export async function reserveIds(collection, count = 1) {
  const amount = Math.max(0, Math.trunc(Number(count) || 0));
  if (amount === 0) return { first: 0, last: 0 };
  if (isMemoryBackend()) {
    const last = (memoryState.counters.get(collection) || 0) + amount;
    memoryState.counters.set(collection, last);
    return { first: last - amount + 1, last };
  }
  const response = await firestoreRequest('POST', ':commit', {
    body: {
      writes: [
        {
          transform: {
            document: documentName('counters', collection),
            fieldTransforms: [
              {
                fieldPath: 'value',
                increment: { integerValue: String(amount) },
              },
            ],
          },
        },
      ],
    },
  });
  await assertOk(response, `Falha ao reservar IDs de ${collection}`);
  const result = await response.json();
  const raw = result?.writeResults?.[0]?.transformResults?.[0]?.integerValue;
  const last = Number(raw);
  if (!Number.isFinite(last) || last <= 0) {
    throw new Error(`Não foi possível obter o novo ID de ${collection}.`);
  }
  return { first: last - amount + 1, last };
}

export async function nextId(collection) {
  const { last } = await reserveIds(collection, 1);
  return last;
}

/** Define o contador de IDs de uma coleção (usado no seed/migração). */
export async function setCounter(collection, value) {
  const last = Math.max(0, Math.trunc(Number(value) || 0));
  if (isMemoryBackend()) {
    memoryState.counters.set(collection, last);
    return;
  }
  await setDoc('counters', collection, { value: last });
}

function buildFirestoreWrite(write) {
  if (write.op === 'delete') {
    return { delete: documentName(write.collection, write.id) };
  }
  if (write.op === 'update') {
    const entries = definedEntries(write.data);
    if (entries.length === 0) return null;
    return {
      update: {
        name: documentName(write.collection, write.id),
        fields: encodeFields(Object.fromEntries(entries)),
      },
      updateMask: { fieldPaths: entries.map(([key]) => key) },
    };
  }
  // op === 'set' (substitui o documento inteiro)
  return {
    update: {
      name: documentName(write.collection, write.id),
      fields: encodeFields(write.data),
    },
  };
}

/** Executa várias gravações (`set`, `update`, `delete`) em lote. */
export async function commitWrites(writes) {
  const list = (writes || []).filter(Boolean);
  if (list.length === 0) return;

  if (isMemoryBackend()) {
    for (const write of list) {
      const collection = memoryCollection(write.collection);
      const docId = String(write.id);
      if (write.op === 'delete') {
        collection.delete(docId);
      } else if (write.op === 'update') {
        const current = collection.get(docId);
        if (!current) continue;
        const next = clone(current);
        for (const [key, value] of definedEntries(write.data)) next[key] = clone(value);
        collection.set(docId, next);
      } else {
        collection.set(docId, clone(write.data));
      }
    }
    return;
  }

  const encoded = list.map(buildFirestoreWrite).filter(Boolean);
  for (let index = 0; index < encoded.length; index += COMMIT_CHUNK_SIZE) {
    const chunk = encoded.slice(index, index + COMMIT_CHUNK_SIZE);
    const response = await firestoreRequest('POST', ':commit', { body: { writes: chunk } });
    await assertOk(response, 'Falha ao gravar lote no Firestore');
  }
}

/**
 * Remove todos os documentos das coleções informadas (usado pelo seed e pela
 * migração). Em memória, simplesmente esvazia as coleções.
 */
export async function clearCollections(collections) {
  const names = [...new Set(collections)];
  if (isMemoryBackend()) {
    for (const name of names) memoryState.collections.delete(name);
    for (const name of names) memoryState.counters.delete(name);
    return;
  }
  for (const collection of names) {
    const rows = await queryCollection(collection);
    if (rows.length === 0) continue;
    const writes = rows.map((row) => ({ op: 'delete', collection, id: row._docId }));
    await commitWrites(writes);
  }
}
