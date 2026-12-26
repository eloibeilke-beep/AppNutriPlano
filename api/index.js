/**
 * Adaptador serverless da API Express do NutriPlano para o Vercel.
 *
 * O front-end (web/dist) e a API (/api/*) ficam no mesmo projeto/domínio,
 * então o login por e-mail/senha funciona sem VITE_API_URL nem CORS.
 *
 * Estratégia de backend:
 *  - Se FIREBASE_SERVICE_ACCOUNT_JSON (ou equivalente) estiver definido:
 *      usa Firestore → dados persistem entre deploys e cold starts.
 *  - Caso contrário (sem credenciais Firebase):
 *      usa memória com seed de demonstração carregado a cada cold start.
 *      Os dados são perdidos quando a função "dorme", mas o app funciona
 *      normalmente para demonstração / testes.
 *
 * Para persistência real na Vercel, configure as variáveis de ambiente:
 *   FIREBASE_PROJECT_ID e FIREBASE_SERVICE_ACCOUNT_JSON
 */

const hasFirebase =
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
  process.env.FIREBASE_SERVICE_ACCOUNT ||
  process.env.GOOGLE_SERVICE_ACCOUNT_JSON ||
  process.env.GOOGLE_APPLICATION_CREDENTIALS ||
  process.env.FIREBASE_ACCESS_TOKEN ||
  process.env.GOOGLE_OAUTH_ACCESS_TOKEN;

if (!hasFirebase) {
  // Sem Firebase: força backend em memória para evitar erros de credencial.
  process.env.DATA_BACKEND = 'memory';
} else {
  process.env.DATA_BACKEND = 'firestore';
}

let appPromise = null;

async function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      const { seedIfEmpty } = await import('../server/src/seed.js');
      await seedIfEmpty();
      const { ensureSuperadmin } = await import('../server/src/superadmin.js');
      await ensureSuperadmin();
      const { default: app } = await import('../server/src/app.js');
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
