import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(serverRoot, '..');

// Carrega .env da raiz do projeto ou da pasta server, se existirem.
for (const envFile of [path.join(repoRoot, '.env'), path.join(serverRoot, '.env')]) {
  if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envFile);
    } catch (error) {
      console.warn(`[env] não foi possível carregar ${envFile}:`, error.message);
    }
  }
}

// Inicializa o backend SQLite (se for o caso) antes de qualquer operação de dados.
const { isSQLiteBackend, initSQLiteBackend, isMemoryBackend } = await import('./store.js');
if (isSQLiteBackend()) {
  const { db } = await import('./db.js');
  initSQLiteBackend(db);
  console.log('  [store] Backend: SQLite →', db.name || 'banco em disco');
} else if (isMemoryBackend()) {
  console.log('  [store] Backend: memória (dados não persistem)');
} else {
  console.log('  [store] Backend: Firestore');
}

const { seedIfEmpty } = await import('./seed.js');
const seeded = await seedIfEmpty();
if (seeded.seeded) {
  console.log('  [seed] Dados de demonstração criados no backend configurado.');
}

// Bancos já existentes (anteriores ao superadmin) recebem a conta padrão uma única vez.
const { ensureSuperadmin } = await import('./superadmin.js');
const superadmin = await ensureSuperadmin();
if (superadmin.created) {
  console.log(`  [superadmin] Conta criada: ${superadmin.email}`);
}

const { default: app } = await import('./app.js');
const port = Number(process.env.PORT) || 4000;

app.listen(port, () => {
  console.log(`\n  NutriPlano API rodando em http://localhost:${port}`);
  console.log('  Contas de demonstração:');
  console.log(`    Superadmin     ${superadmin.email}  / (SUPERADMIN_PASSWORD ou admin123)`);
  console.log('    Nutricionista  nutri@nutriplano.app  / nutri123');
  console.log('    Paciente       ana@nutriplano.app    / cliente123\n');
});
