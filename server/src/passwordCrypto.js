import crypto from 'node:crypto';

/**
 * Criptografia reversível das senhas de equipe gravadas no Firestore.
 *
 * Algoritmo: AES-256-GCM (autenticado). Formato do valor gravado em
 * `users/{uid}.passwordEncrypted`:
 *
 *   enc:v1:<iv_base64>:<tag_base64>:<ciphertext_base64>
 *
 * A chave vem de PASSWORD_ENCRYPTION_KEY:
 *  - 64 caracteres hexadecimais (32 bytes) -> usada diretamente;
 *  - base64 de 32 bytes -> usada diretamente;
 *  - qualquer outra string -> derivada com SHA-256.
 *
 * Sem a mesma chave não é possível descriptografar. Nunca versione a chave.
 */

const PREFIX = 'enc:v1';
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

export function getPasswordKey() {
  const raw = (process.env.PASSWORD_ENCRYPTION_KEY || '').trim();
  if (!raw) {
    throw new Error(
      'PASSWORD_ENCRYPTION_KEY não configurada. Defina uma chave (ex.: 64 caracteres hexadecimais) para gravar a senha criptografada no Firestore.',
    );
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, 'hex');
  if (/^[A-Za-z0-9+/]{43}=$|^[A-Za-z0-9+/]{44}$/.test(raw)) {
    const decoded = Buffer.from(raw, 'base64');
    if (decoded.length === 32) return decoded;
  }
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

export function isPasswordEncryptionConfigured() {
  try {
    getPasswordKey();
    return true;
  } catch {
    return false;
  }
}

export function encryptPassword(plainPassword) {
  if (typeof plainPassword !== 'string' || plainPassword.length === 0) {
    throw new Error('Senha vazia não pode ser criptografada.');
  }
  const key = getPasswordKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: TAG_LENGTH });
  const ciphertext = Buffer.concat([cipher.update(plainPassword, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}:${iv.toString('base64')}:${tag.toString('base64')}:${ciphertext.toString('base64')}`;
}

export function decryptPassword(payload) {
  const parts = String(payload || '').split(':');
  if (parts.length !== 5 || parts[0] !== 'enc' || parts[1] !== 'v1') {
    throw new Error('Formato de senha criptografada inválido (esperado enc:v1:<iv>:<tag>:<ciphertext>).');
  }
  const [, , ivB64, tagB64, ciphertextB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  if (iv.length !== IV_LENGTH || tag.length !== TAG_LENGTH) {
    throw new Error('Senha criptografada corrompida (IV/tag com tamanho inválido).');
  }
  const decipher = crypto.createDecipheriv(ALGORITHM, getPasswordKey(), iv, { authTagLength: TAG_LENGTH });
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([
      decipher.update(Buffer.from(ciphertextB64, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    throw new Error(
      'Não foi possível descriptografar: verifique se PASSWORD_ENCRYPTION_KEY é a mesma chave usada para criptografar.',
    );
  }
}
