// Run the same Pages handler in Vite, including the test server-config override.
export const accountRoutes = {
  name: 'atc-account',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      const match = /^\/account\/([a-z]+)$/.exec(req.url);
      if (!match || req.method !== 'POST') return next();
      try {
        const { onRequestPost } = await server.ssrLoadModule('/functions/account/[action].js');
        const request = new Request('http://' + req.headers.host + req.url, {
          method: 'POST', headers: req.headers, body: req, duplex: 'half',
        });
        const response = await onRequestPost({ request, params: { action: match[1] } });
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(await response.text());
      } catch (e) { next(e); }
    });
  },
};
