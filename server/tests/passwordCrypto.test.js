import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { decryptPassword, encryptPassword, isPasswordEncryptionConfigured } from '../src/passwordCrypto.js';

const originalKey = process.env.PASSWORD_ENCRYPTION_KEY;

beforeEach(() => {
  process.env.PASSWORD_ENCRYPTION_KEY = 'ab'.repeat(32);
});

afterEach(() => {
  if (originalKey === undefined) delete process.env.PASSWORD_ENCRYPTION_KEY;
  else process.env.PASSWORD_ENCRYPTION_KEY = originalKey;
});

describe('passwordCrypto — AES-256-GCM', () => {
  it('criptografa e descriptografa mantendo o texto original', () => {
    const encrypted = encryptPassword('yJMCQr6LT7');
    expect(encrypted).toMatch(/^enc:v1:/);
    expect(encrypted).not.toContain('yJMCQr6LT7');
    expect(encrypted.split(':')).toHaveLength(5);
    expect(decryptPassword(encrypted)).toBe('yJMCQr6LT7');
  });

  it('usa IV aleatório (mesma senha gera textos cifrados diferentes)', () => {
    const first = encryptPassword('senhaSegura123');
    const second = encryptPassword('senhaSegura123');
    expect(first).not.toBe(second);
    expect(decryptPassword(first)).toBe('senhaSegura123');
    expect(decryptPassword(second)).toBe('senhaSegura123');
  });

  it('aceita chave em base64 de 32 bytes ou frase secreta (derivada com SHA-256)', () => {
    process.env.PASSWORD_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString('base64');
    expect(decryptPassword(encryptPassword('base64-key'))).toBe('base64-key');

    process.env.PASSWORD_ENCRYPTION_KEY = 'minha frase secreta longa';
    expect(decryptPassword(encryptPassword('passphrase-key'))).toBe('passphrase-key');
  });

  it('falha ao descriptografar com outra chave ou payload inválido', () => {
    const encrypted = encryptPassword('segredo');
    process.env.PASSWORD_ENCRYPTION_KEY = 'cd'.repeat(32);
    expect(() => decryptPassword(encrypted)).toThrow(/PASSWORD_ENCRYPTION_KEY/);
    expect(() => decryptPassword('texto-qualquer')).toThrow(/Formato/);
  });

  it('informa quando a chave não está configurada', () => {
    delete process.env.PASSWORD_ENCRYPTION_KEY;
    expect(isPasswordEncryptionConfigured()).toBe(false);
    expect(() => encryptPassword('x')).toThrow(/PASSWORD_ENCRYPTION_KEY/);
    process.env.PASSWORD_ENCRYPTION_KEY = 'ab'.repeat(32);
    expect(isPasswordEncryptionConfigured()).toBe(true);
  });
});
