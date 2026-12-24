#!/usr/bin/env node
/**
 * Mostra a senha criptografada de uma conta de equipe gravada no Firestore.
 *
 * Uso:
 *   npm run firebase:password -- u_danielscherendacruz
 *   npm run firebase:password -- danielscherendacruz@gmail.com
 *   npm run firebase:password -- --ciphertext "enc:v1:..."
 *
 * A descriptografia usa PASSWORD_ENCRYPTION_KEY (do .env da raiz ou do ambiente),
 * que precisa ser a mesma chave usada quando a senha foi gravada.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { getFirestoreAccessToken } from '../server/src/firebaseAuth.js';
import { decryptPassword } from '../server/src/passwordCrypto.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const serverRoot = path.join(repoRoot, 'server');

for (const envFile of [path.join(repoRoot, '.env'), path.join(serverRoot, '.env')]) {
  if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envFile);
    } catch {
      /* arquivo .env opcional */
    }
  }
}

const PROJECT_ID = (process.env.FIREBASE_PROJECT_ID || 'appnutriplano').trim();
const BASE_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

function readOption(name) {
  const index = process.argv.indexOf(name);
  if (index === -1) return null;
  return process.argv[index + 1] ?? '';
}

async function firestoreGet(pathname, token) {
  const response = await fetch(`${BASE_URL}/${pathname}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return response;
}

async function findUserByEmail(email, token) {
  let pageToken = '';
  for (let page = 0; page < 20; page += 1) {
    const query = new URLSearchParams({ pageSize: '100' });
    if (pageToken) query.set('pageToken', pageToken);
    const response = await firestoreGet(`users?${query.toString()}`, token);
    if (!response.ok) {
      throw new Error(`Falha ao listar usuários no Firestore (${response.status}): ${await response.text()}`);
    }
    const body = await response.json();
    for (const doc of body.documents || []) {
      const docEmail = String(doc.fields?.email?.stringValue || '').toLowerCase();
      if (docEmail === email) return doc;
    }
    pageToken = body.nextPageToken || '';
    if (!pageToken) break;
  }
  return null;
}

async function main() {
  const ciphertextOption = readOption('--ciphertext');
  if (ciphertextOption) {
    const plain = decryptPassword(ciphertextOption);
    console.log(`Senha descriptografada: ${plain}`);
    return;
  }

  const target = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
  if (!target) {
    console.error(
      'Informe o UID (ex.: u_danielscherendacruz), o e-mail da conta ou --ciphertext "enc:v1:...".\n' +
        'Ex.: npm run firebase:password -- u_danielscherendacruz',
    );
    process.exitCode = 1;
    return;
  }

  const token = await getFirestoreAccessToken();
  let doc;
  let uid = target;

  if (target.includes('@')) {
    doc = await findUserByEmail(target.trim().toLowerCase(), token);
    if (!doc) throw new Error(`Nenhum usuário com o e-mail ${target} foi encontrado no Firestore.`);
    uid = doc.name.split('/').pop();
  } else {
    const response = await firestoreGet(`users/${encodeURIComponent(target)}`, token);
    if (response.status === 404) throw new Error(`Documento users/${target} não existe no Firestore.`);
    if (!response.ok) {
      throw new Error(`Falha ao ler users/${target} no Firestore (${response.status}): ${await response.text()}`);
    }
    doc = await response.json();
  }

  const email = doc.fields?.email?.stringValue || '';
  const name = doc.fields?.name?.stringValue || '';
  const payload = doc.fields?.passwordEncrypted?.stringValue;

  console.log(`Conta: ${name} <${email}> (users/${uid})`);
  if (!payload) {
    console.log(
      'Este documento não tem o campo passwordEncrypted. Redefina a senha em Equipe (ou pela API) para gravá-la criptografada.',
    );
    process.exitCode = 1;
    return;
  }
  console.log(`Criptografado: ${payload.slice(0, 28)}...`);
  console.log(`Senha: ${decryptPassword(payload)}`);
}

try {
  await main();
} catch (error) {
  console.error(`Erro: ${error?.message || error}`);
  process.exitCode = 1;
}
