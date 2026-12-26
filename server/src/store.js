import { getFirestoreAccessToken } from './firebaseAuth.js';

/**
 * Camada de acesso a documentos usada por toda a API.
 *
 * Backends disponíveis (escolhidos por variáveis de ambiente):
 *  1. SQLite  — DATA_BACKEND=sqlite  ou  DB_PATH=<caminho>  (padrão quando
 *               FIREBASE_SYNC_DISABLED não está ativo e não há credenciais Firebase)
 *  2. Memória — DATA_BACKEND=memory  ou  DB_PATH=:memory:
 *  3. Firestore — padrão quando há credenciais Firebase configuradas
 *
 * Quando FIREBASE_SYNC_DISABLED=1 (ou variantes), o backend escolhido é SQLite
 * (ou memória se DB_PATH=:memory:), nunca o Firestore.
 *
 * Documentos são objetos JavaScript simples (camelCase). Cada documento de
 * coleção numérica carrega o campo `id` com o ID numérico exposto pela API.
 */

const REQUEST_TIMEOUT_MS = 15000;
const QUERY_LIMIT = 10000;
const COMMIT_CHUNK_SIZE = 400;

// ---------------------------------------------------------------------------
// Detecção de backend
// ---------------------------------------------------------------------------

function detectBackend() {
  const explicit = String(process.env.DATA_BACKEND || '').trim().toLowerCase();
  if (explicit === 'memory') return 'memory';
  if (explicit === 'sqlite') return 'sqlite';
  if (explicit === 'firestore') return 'firestore';

  if (process.env.DB_PATH === ':memory:') return 'memory';

  const disabled = String(process.env.FIREBASE_SYNC_DISABLED || '').trim().toLowerCase();
  const firestoreDisabled =
    disabled === '1' || disabled === 'true' || disabled === 'yes' || disabled === 'on';

  if (firestoreDisabled) {
    // Se DB_PATH está definido (e não é :memory:), usa SQLite. Senão SQLite padrão.
    return 'sqlite';
  }

  // Se há credenciais Firebase, usa Firestore; caso contrário, SQLite como fallback seguro.
  const hasFirebase =
    process.env.FIREBASE_ACCESS_TOKEN ||
    process.env.GOOGLE_OAUTH_ACCESS_TOKEN ||
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
    process.env.FIREBASE_SERVICE_ACCOUNT ||
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS;

  return hasFirebase ? 'firestore' : 'sqlite';
}

const BACKEND = detectBackend();

export function isMemoryBackend() {
  return BACKEND === 'memory';
}

export function isSQLiteBackend() {
  return BACKEND === 'sqlite';
}

// ---------------------------------------------------------------------------
// Backend SQLite
// ---------------------------------------------------------------------------

let _sqliteDb = null;

function getSQLiteDb() {
  if (_sqliteDb) return _sqliteDb;
  // Importação dinâmica síncrona via require-style usando createRequire,
  // mas better-sqlite3 é síncrono — importamos o db.js diretamente.
  // Como store.js é ESM, usamos um import() dinâmico resolvido na inicialização.
  // Para evitar await no topo, inicializamos via um getter que é chamado
  // somente após o módulo db.js já ter sido carregado (o index.js importa
  // store.js indiretamente via repo.js, sempre após db.js via seed/superadmin).
  throw new Error('[store] SQLite não inicializado. Chame initSQLiteBackend() primeiro.');
}

export function initSQLiteBackend(db) {
  if (_sqliteDb) return;
  _sqliteDb = db;

  // Cria a tabela genérica de documentos se ainda não existir.
  _sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS kv_store (
      collection TEXT NOT NULL,
      doc_id     TEXT NOT NULL,
      data       TEXT NOT NULL,
      PRIMARY KEY (collection, doc_id)
    );
    CREATE TABLE IF NOT EXISTS kv_counters (
      collection TEXT PRIMARY KEY,
      value      INTEGER NOT NULL DEFAULT 0
    );
  `);
}

function sqliteGetDoc(collection, id) {
  const db = _sqliteDb;
  if (!db) throw new Error('[store] SQLite não inicializado.');
  const docId = String(id);
  const row = db.prepare('SELECT data FROM kv_store WHERE collection = ? AND doc_id = ?').get(collection, docId);
  if (!row) return null;
  return JSON.parse(row.data);
}

function sqliteSetDoc(collection, id, data) {
  const db = _sqliteDb;
  const docId = String(id);
  db.prepare(
    'INSERT INTO kv_store (collection, doc_id, data) VALUES (?, ?, ?) ON CONFLICT(collection, doc_id) DO UPDATE SET data = excluded.data',
  ).run(collection, docId, JSON.stringify(data));
}

function sqliteUpdateDoc(collection, id, patch) {
  const db = _sqliteDb;
  const docId = String(id);
  const row = db.prepare('SELECT data FROM kv_store WHERE collection = ? AND doc_id = ?').get(collection, docId);
  if (!row) return false;
  const current = JSON.parse(row.data);
  const next = { ...current };
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) next[key] = value;
  }
  db.prepare('UPDATE kv_store SET data = ? WHERE collection = ? AND doc_id = ?').run(
    JSON.stringify(next), collection, docId,
  );
  return true;
}

function sqliteDeleteDoc(collection, id) {
  const db = _sqliteDb;
  db.prepare('DELETE FROM kv_store WHERE collection = ? AND doc_id = ?').run(collection, String(id));
}

function sqliteQueryCollection(collection, where) {
  const db = _sqliteDb;
  const rows = db.prepare('SELECT doc_id, data FROM kv_store WHERE collection = ?').all(collection);
  const results = [];
  for (const row of rows) {
    const doc = JSON.parse(row.data);
    doc._docId = row.doc_id;
    if (where && doc[where.field] !== where.value) continue;
    results.push(doc);
  }
  return results;
}

function sqliteReserveIds(collection, count) {
  const db = _sqliteDb;
  const amount = Math.max(0, Math.trunc(Number(count) || 0));
  if (amount === 0) return { first: 0, last: 0 };
  db.prepare(
    'INSERT INTO kv_counters (collection, value) VALUES (?, ?) ON CONFLICT(collection) DO UPDATE SET value = value + ?',
  ).run(collection, amount, amount);
  const { value: last } = db.prepare('SELECT value FROM kv_counters WHERE collection = ?').get(collection);
  return { first: last - amount + 1, last };
}

function sqliteSetCounter(collection, value) {
  const db = _sqliteDb;
  const last = Math.max(0, Math.trunc(Number(value) || 0));
  db.prepare(
    'INSERT INTO kv_counters (collection, value) VALUES (?, ?) ON CONFLICT(collection) DO UPDATE SET value = ?',
  ).run(collection, last, last);
}

function sqliteClearCollections(collections) {
  const db = _sqliteDb;
  const clear = db.transaction((names) => {
    for (const name of names) {
      db.prepare('DELETE FROM kv_store WHERE collection = ?').run(name);
      db.prepare('DELETE FROM kv_counters WHERE collection = ?').run(name);
    }
  });
  clear([...new Set(collections)]);
}

function sqliteCommitWrites(writes) {
  const db = _sqliteDb;
  const list = (writes || []).filter(Boolean);
  if (list.length === 0) return;
  const commit = db.transaction((items) => {
    for (const write of items) {
      const docId = String(write.id);
      if (write.op === 'delete') {
        db.prepare('DELETE FROM kv_store WHERE collection = ? AND doc_id = ?').run(write.collection, docId);
      } else if (write.op === 'update') {
        const row = db.prepare('SELECT data FROM kv_store WHERE collection = ? AND doc_id = ?').get(write.collection, docId);
        if (!row) continue;
        const current = JSON.parse(row.data);
        const next = { ...current };
        for (const [key, value] of Object.entries(write.data || {})) {
          if (value !== undefined) next[key] = value;
        }
        db.prepare('UPDATE kv_store SET data = ? WHERE collection = ? AND doc_id = ?').run(
          JSON.stringify(next), write.collection, docId,
        );
      } else {
        // set
        db.prepare(
          'INSERT INTO kv_store (collection, doc_id, data) VALUES (?, ?, ?) ON CONFLICT(collection, doc_id) DO UPDATE SET data = excluded.data',
        ).run(write.collection, docId, JSON.stringify(write.data));
      }
    }
  });
  commit(list);
}

// ---------------------------------------------------------------------------
// Backend em memória
// ---------------------------------------------------------------------------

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
  if (BACKEND === 'memory') {
    const data = memoryCollection(collection).get(docId);
    return data ? clone(data) : null;
  }
  if (BACKEND === 'sqlite') {
    return sqliteGetDoc(collection, docId);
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
  if (BACKEND === 'memory') {
    memoryCollection(collection).set(docId, payload);
    return;
  }
  if (BACKEND === 'sqlite') {
    sqliteSetDoc(collection, docId, data);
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
  if (BACKEND === 'memory') {
    const collectionMap = memoryCollection(collection);
    const current = collectionMap.get(docId);
    if (!current) return false;
    const next = clone(current);
    for (const [key, value] of entries) next[key] = clone(value);
    collectionMap.set(docId, next);
    return true;
  }
  if (BACKEND === 'sqlite') {
    return sqliteUpdateDoc(collection, docId, Object.fromEntries(entries));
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
  if (BACKEND === 'memory') {
    memoryCollection(collection).delete(docId);
    return;
  }
  if (BACKEND === 'sqlite') {
    sqliteDeleteDoc(collection, docId);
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
  if (BACKEND === 'memory') {
    const rows = [];
    for (const [docId, data] of memoryCollection(collection).entries()) {
      if (where && data[where.field] !== where.value) continue;
      rows.push({ ...clone(data), _docId: docId });
    }
    return rows;
  }
  if (BACKEND === 'sqlite') {
    return sqliteQueryCollection(collection, where);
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
  if (BACKEND === 'memory') {
    const last = (memoryState.counters.get(collection) || 0) + amount;
    memoryState.counters.set(collection, last);
    return { first: last - amount + 1, last };
  }
  if (BACKEND === 'sqlite') {
    return sqliteReserveIds(collection, amount);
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
  if (BACKEND === 'memory') {
    memoryState.counters.set(collection, last);
    return;
  }
  if (BACKEND === 'sqlite') {
    sqliteSetCounter(collection, last);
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

  if (BACKEND === 'memory') {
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

  if (BACKEND === 'sqlite') {
    sqliteCommitWrites(list);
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
  if (BACKEND === 'memory') {
    for (const name of names) memoryState.collections.delete(name);
    for (const name of names) memoryState.counters.delete(name);
    return;
  }
  if (BACKEND === 'sqlite') {
    sqliteClearCollections(names);
    return;
  }
  for (const collection of names) {
    const rows = await queryCollection(collection);
    if (rows.length === 0) continue;
    const writes = rows.map((row) => ({ op: 'delete', collection, id: row._docId }));
    await commitWrites(writes);
  }
}
