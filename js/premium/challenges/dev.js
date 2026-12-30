// Bind the isolated, in-memory server to the same origin as the game in Vite.
// Load the account adapter only for these requests. No production routes.
export const challengeRoutes = {
  name: 'atc-challenges',
  apply: 'serve',
  configureServer(server) {
    let handler;
    async function init() {
      const [{ createChallengeServer }, { premiumDevEnv }, { verifiedAccountUid }] = await Promise.all([
        server.ssrLoadModule('/js/premium/challenges/server.js'),
        server.ssrLoadModule('/js/premium/billing/dev.js'),
        server.ssrLoadModule('/js/premium/billing/auth.js'),
      ]);
      const env = premiumDevEnv();
      return createChallengeServer({ env, authenticate: request => verifiedAccountUid(request, env) });
    }
    server.middlewares.use(async (req, res, next) => {
      if (!req.url?.startsWith('/account/challenges/')) return next();
      if (req.method !== 'POST') { res.writeHead(405).end(); return; }
      try {
        const handle = await (handler ??= init().catch(error => { handler = null; throw error; }));
        const origin = (req.socket.encrypted ? 'https://' : 'http://') + req.headers.host;
        const request = new Request(origin + req.url, {
          method: 'POST', headers: req.headers, body: req, duplex: 'half',
        });
        const response = await handle(request);
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(await response.text());
      } catch {
        res.writeHead(503, { 'cache-control': 'no-store' }).end();
      }
    });
  },
};
