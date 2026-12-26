/**
 * Adaptador serverless da API Express do NutriPlano para o Vercel.
 *
 * O front-end (web/dist) e a API (/api/*) ficam no mesmo projeto/domínio,
 * então o login por e-mail/senha funciona sem VITE_API_URL nem CORS.
 *
 * Toda a persistência é feita no Cloud Firestore (veja server/src/store.js e
 * server/src/repo.js), então não há banco local/snapshot em disco: os dados
 * sobrevivem a cold starts e deploys. As credenciais vêm das variáveis de
 * ambiente do Vercel (FIREBASE_SERVICE_ACCOUNT_JSON e FIREBASE_PROJECT_ID).
 */
let appPromise = null;

async function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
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
