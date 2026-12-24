import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { clearFirestoreTokenCache } from '../src/firebaseAuth.js';
import { buildUserIds } from '../src/firebaseIds.js';
import { deleteUserFromFirestore, resolveUserUid, syncUserToFirestore } from '../src/firestore.js';

const originalFetch = globalThis.fetch;

function mockFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  };
  return calls;
}

beforeEach(() => {
  process.env.FIREBASE_SYNC_DISABLED = '0';
  process.env.FIREBASE_ACCESS_TOKEN = 'token-de-teste';
  process.env.FIREBASE_PROJECT_ID = 'appnutriplano';
  clearFirestoreTokenCache();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  delete process.env.FIREBASE_SYNC_DISABLED;
  delete process.env.FIREBASE_ACCESS_TOKEN;
  delete process.env.FIREBASE_PROJECT_ID;
});

describe('Firestore — IDs e sincronização de contas', () => {
  it('gera UIDs estáveis e evita colisões de e-mail', () => {
    const ids = buildUserIds([
      { id: 1, email: 'admin@nutriplano.app' },
      { id: 10, email: 'daniel@nutriplano.app' },
      { id: 11, email: 'daniel.silva@exemplo.com' },
      { id: 12, email: 'daniel.silva@outro.com' },
    ]);
    expect(ids.get(1)).toBe('u_admin');
    expect(ids.get(10)).toBe('u_daniel');
    expect(ids.get(11)).toBe('u_daniel_silva');
    expect(ids.get(12)).toBe('u_daniel_silva_12');

    // Resolve o mesmo UID para a conta nova considerando todos os usuários.
    const novo = { id: 11, email: 'danielscherendacruz@gmail.com' };
    expect(resolveUserUid(novo, [{ id: 1, email: 'admin@nutriplano.app' }, novo])).toBe(
      'u_danielscherendacruz',
    );
  });

  it('cria/atualiza users/{uid} com os mesmos campos do seed', async () => {
    const calls = mockFetch(() => new Response('{}', { status: 200 }));
    const row = {
      id: 11,
      name: 'Daniel Scheren da Cruz',
      email: 'danielscherendacruz@gmail.com',
      role: 'nutritionist',
      avatar_color: 'sky',
      created_at: '2026-12-24T00:00:00.000Z',
    };

    const status = await syncUserToFirestore(row, [{ id: 7, email: 'admin@nutriplano.app' }, row]);
    expect(status).toEqual({ synced: true, uid: 'u_danielscherendacruz' });

    expect(calls).toHaveLength(1);
    const { url, init } = calls[0];
    expect(url).toBe(
      'https://firestore.googleapis.com/v1/projects/appnutriplano/databases/(default)/documents/users/u_danielscherendacruz',
    );
    expect(init.method).toBe('PATCH');
    expect(init.headers.Authorization).toBe('Bearer token-de-teste');

    const body = JSON.parse(init.body);
    expect(body.fields).toMatchObject({
      legacyId: { integerValue: '11' },
      name: { stringValue: 'Daniel Scheren da Cruz' },
      email: { stringValue: 'danielscherendacruz@gmail.com' },
      role: { stringValue: 'nutritionist' },
      avatarColor: { stringValue: 'sky' },
      clientId: { nullValue: null },
      createdAt: { stringValue: '2026-12-24T00:00:00.000Z' },
    });
  });

  it('exclui users/{uid} e trata documento já ausente (404) como sincronizado', async () => {
    const calls = mockFetch((url, init) => {
      if (init.method === 'DELETE' && url.endsWith('/u_removido')) return new Response(null, { status: 200 });
      if (init.method === 'DELETE' && url.endsWith('/u_ja_ausente')) return new Response(null, { status: 404 });
      return new Response('{}', { status: 500 });
    });

    await expect(deleteUserFromFirestore('u_removido')).resolves.toEqual({
      synced: true,
      uid: 'u_removido',
      deleted: true,
    });
    await expect(deleteUserFromFirestore('u_ja_ausente')).resolves.toEqual({
      synced: true,
      uid: 'u_ja_ausente',
      deleted: false,
    });
    expect(calls.every((call) => call.init.method === 'DELETE')).toBe(true);
    expect(calls[0].url).toContain('/projects/appnutriplano/databases/(default)/documents/users/u_removido');
  });

  it('devolve o erro do Firestore sem lançar exceção', async () => {
    mockFetch(() => new Response(JSON.stringify({ error: { message: 'permissão negada' } }), { status: 403 }));
    const status = await deleteUserFromFirestore('u_x');
    expect(status.synced).toBe(false);
    expect(status.error).toContain('403');
    expect(status.error).toContain('permissão negada');

    mockFetch(() => Promise.reject(new Error('rede indisponível')));
    const network = await syncUserToFirestore({
      id: 1,
      name: 'Teste',
      email: 'teste@exemplo.com',
      role: 'nutritionist',
      avatar_color: 'emerald',
      created_at: '2026-12-24T00:00:00.000Z',
    });
    expect(network.synced).toBe(false);
    expect(network.error).toContain('rede indisponível');
  });

  it('não chama o Firebase quando a sincronização está desativada', async () => {
    process.env.FIREBASE_SYNC_DISABLED = '1';
    const calls = mockFetch(() => new Response('{}', { status: 200 }));
    const status = await deleteUserFromFirestore('u_x');
    expect(status).toMatchObject({ synced: false, skipped: true, uid: 'u_x' });
    expect(calls).toHaveLength(0);
  });
});
