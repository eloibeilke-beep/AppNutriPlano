/**
 * IDs determinísticos dos documentos `users/{uid}` no Cloud Firestore.
 *
 * Mantido em um módulo compartilhado para que o seed (`scripts/firebase-seed.mjs`),
 * a importação de Auth e a sincronização em tempo real da equipe usem exatamente
 * o mesmo UID para cada usuário do SQLite.
 */

// IDs legíveis e determinísticos. Também servem como UID quando o Firebase Auth for ativado.
export const KNOWN_UIDS = {
  'admin@nutriplano.app': 'u_admin',
  'nutri@nutriplano.app': 'u_nutri',
  'ana@nutriplano.app': 'u_ana',
  'carlos@nutriplano.app': 'u_carlos',
  'juliana@nutriplano.app': 'u_juliana',
  'rafael@nutriplano.app': 'u_rafael',
  'fernanda@nutriplano.app': 'u_fernanda',
};

export function buildUserIds(users) {
  const map = new Map();
  const used = new Set();
  for (const user of users) {
    const email = String(user.email || '').toLowerCase();
    const known = KNOWN_UIDS[email];
    if (known && !used.has(known)) {
      used.add(known);
      map.set(user.id, known);
      continue;
    }
    const local = email.split('@')[0].replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || `user_${user.id}`;
    const base = known || `u_${local}`;
    let candidate = base;
    let suffix = user.id;
    while (used.has(candidate)) {
      candidate = `${base}_${suffix}`;
      suffix += 1;
    }
    used.add(candidate);
    map.set(user.id, candidate);
  }
  return map;
}
