// Opt-in only. A normal Vite session still uses dev/account.js unchanged.
export const premiumBillingDev = {
  name: 'atc-test-billing',
  apply: 'serve',
  load(id) {
    if (process.env.ATC_PREMIUM_ORIGIN && id.endsWith('/server-config.js')) {
      const local = process.env.ATC_PREMIUM_ACCOUNTS || '';
      const safe = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(local);
      return 'export const SERVER_URL = ' + JSON.stringify(safe ? local : '') + ';';
    }
  },
  configureServer(server) {
    if (!process.env.ATC_PREMIUM_ORIGIN) return;
    server.middlewares.use(async (req, res, next) => {
      if (!/^\/(account\/([a-z]+|premium\/(status|portal|checkout))|stripe\/webhook)$/.test(req.url)) return next();
      try {
        const { premiumDevEnv } = await server.ssrLoadModule('/js/premium/billing/dev.js');
        const { handleBilling } = await server.ssrLoadModule('/js/premium/billing/handler.js');
        const url = (req.socket.encrypted ? 'https://' : 'http://') + req.headers.host + req.url;
        const request = new Request(url, { method: req.method, headers: req.headers,
          body: req.method === 'POST' ? req : undefined, duplex: 'half' });
        const response = await handleBilling(request, premiumDevEnv());
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(await response.text());
      } catch {
        res.writeHead(503, { 'cache-control': 'no-store' }).end();
      }
    });
  },
};
