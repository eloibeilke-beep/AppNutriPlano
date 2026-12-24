/**
 * Adaptador serverless da API Express do NutriPlano para o Vercel.
 *
 * O front-end (web/dist) e a API (/api/*) ficam no mesmo projeto/domínio,
 * então o login por e-mail/senha funciona sem VITE_API_URL nem CORS.
 *
 * ATENÇÃO: funções serverless têm disco efêmero. O SQLite é copiado de um
 * snapshot versionado (server/snapshot/nutriplano.db) para /tmp a cada cold
 * start; alterações feitas em produção (novos usuários, cardápios etc.) são
 * mantidas apenas enquanto a instância estiver quente. Para persistência real,
 * publique a API no Render (veja render.yaml) e configure VITE_API_URL.
 */
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SNAPSHOT = path.join(__dirname, '..', 'server', 'snapshot', 'nutriplano.db');

let appPromise = null;

async function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      if (!fs.existsSync(SNAPSHOT)) {
        throw new Error(`Snapshot do banco não encontrado em ${SNAPSHOT}`);
      }
      const hash = crypto.createHash('sha256').update(fs.readFileSync(SNAPSHOT)).digest('hex').slice(0, 12);
      const dbPath = path.join(os.tmpdir(), `nutriplano-${hash}.db`);
      if (!fs.existsSync(dbPath)) {
        fs.copyFileSync(SNAPSHOT, dbPath);
      }
      process.env.DB_PATH = dbPath;

      const { default: app } = await import('../server/src/app.js');
      const { seedIfEmpty } = await import('../server/src/seed.js');
      seedIfEmpty();
      const { ensureSuperadmin } = await import('../server/src/superadmin.js');
      ensureSuperadmin();
      return app;
    })();
  }
  return appPromise;
}

module.exports = async (req, res) => {
  try {
    const app = await getApp();
    return app(req, res);
  } catch (error) {
    console.error('[api] falha ao inicializar a API:', error);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Erro interno do servidor.' }));
    }
    return undefined;
  }
};
