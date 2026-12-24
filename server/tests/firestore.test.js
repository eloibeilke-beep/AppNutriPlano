import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { clearFirestoreTokenCache } from '../src/firebaseAuth.js';
import { buildUserIds } from '../src/firebaseIds.js';
import {
  deleteUserFromFirestore,
  fetchUserPasswordEncrypted,
  resolveUserUid,
  syncUserToFirestore,
} from '../src/firestore.js';
import { decryptPassword } from '../src/passwordCrypto.js';

const originalFetch = globalThis.fetch;
const TEST_KEY = '11'.repeat(32);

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
  process.env.PASSWORD_ENCRYPTION_KEY = TEST_KEY;
  clearFirestoreTokenCache();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  delete process.env.FIREBASE_SYNC_DISABLED;
  delete process.env.FIREBASE_ACCESS_TOKEN;
  delete process.env.FIREBASE_PROJECT_ID;
  delete process.env.PASSWORD_ENCRYPTION_KEY;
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

  it('atualiza só os campos de perfil com updateMask quando não recebe senha', async () => {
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
    const parsed = new URL(url);
    expect(parsed.origin + parsed.pathname).toBe(
      'https://firestore.googleapis.com/v1/projects/appnutriplano/databases/(default)/documents/users/u_danielscherendacruz',
    );
    // updateMask de perfil preserva um passwordEncrypted já existente no documento.
    expect(parsed.searchParams.getAll('updateMask.fieldPaths')).toEqual([
      'legacyId',
      'name',
      'email',
      'role',
      'avatarColor',
      'clientId',
      'createdAt',
    ]);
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
    expect(body.fields.passwordEncrypted).toBeUndefined();
  });

  it('grava a senha criptografada (AES-256-GCM) no documento ao criar/redefinir', async () => {
    const calls = mockFetch(() => new Response('{}', { status: 200 }));
    const row = {
      id: 11,
      name: 'Daniel Scheren da Cruz',
      email: 'danielscherendacruz@gmail.com',
      role: 'nutritionist',
      avatar_color: 'rose',
      created_at: '2026-12-24T02:06:37.291Z',
    };

    const status = await syncUserToFirestore(row, [row], { password: 'yJMCQr6LT7' });
    expect(status).toEqual({ synced: true, uid: 'u_danielscherendacruz', passwordSynced: true });

    const { url, init } = calls[0];
    expect(new URL(url).search).toBe('');
    const body = JSON.parse(init.body);
    const encrypted = body.fields.passwordEncrypted?.stringValue;
    expect(encrypted).toMatch(/^enc:v1:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/);
    expect(encrypted).not.toContain('yJMCQr6LT7');
    expect(init.body).not.toContain('yJMCQr6LT7');
    expect(decryptPassword(encrypted)).toBe('yJMCQr6LT7');
    expect(body.fields.email).toEqual({ stringValue: 'danielscherendacruz@gmail.com' });
  });

  it('sem PASSWORD_ENCRYPTION_KEY ainda salva o perfil, sem apagar a senha antiga e avisando o erro', async () => {
    delete process.env.PASSWORD_ENCRYPTION_KEY;
    const calls = mockFetch(() => new Response('{}', { status: 200 }));
    const row = {
      id: 11,
      name: 'Daniel',
      email: 'danielscherendacruz@gmail.com',
      role: 'nutritionist',
      avatar_color: 'rose',
      created_at: '2026-12-24T02:06:37.291Z',
    };

    const status = await syncUserToFirestore(row, [row], { password: 'yJMCQr6LT7' });
    expect(status.synced).toBe(true);
    expect(status.passwordSynced).toBe(false);
    expect(status.passwordError).toContain('PASSWORD_ENCRYPTION_KEY');

    const parsed = new URL(calls[0].url);
    expect(parsed.searchParams.getAll('updateMask.fieldPaths')).not.toContain('passwordEncrypted');
    const body = JSON.parse(calls[0].init.body);
    expect(body.fields.passwordEncrypted).toBeUndefined();
  });

  it('lê o passwordEncrypted do documento antigo (troca de e-mail/UID)', async () => {
    const encrypted = 'enc:v1:fake:fake:fake';
    mockFetch((url, init) => {
      if (init.method === 'GET' && url.endsWith('/users/u_antigo')) {
        return new Response(
          JSON.stringify({ fields: { passwordEncrypted: { stringValue: encrypted } } }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    await expect(fetchUserPasswordEncrypted('u_antigo')).resolves.toEqual({ passwordEncrypted: encrypted });
    await expect(fetchUserPasswordEncrypted('u_inexistente')).resolves.toEqual({
      passwordEncrypted: null,
      missing: true,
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
