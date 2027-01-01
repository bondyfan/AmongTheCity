// The live game, release marker, large streamed map and radio always use
// the network. A lost connection should never boot an outdated multiplayer client.
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.mode !== 'navigate' || request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !['/', '/index.html', '/hra', '/hra.html'].includes(url.pathname)) return;
  event.respondWith(fetch(request).catch(() => new Response(`<!doctype html>
<html lang="cs"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<title>Among The City</title>
<style>body{margin:0;background:#0a0c1a;color:#fff4dd;font:16px system-ui;min-height:100dvh;display:grid;place-items:center;text-align:center}main{padding:32px}a{display:inline-block;padding:13px 22px;background:#ffc082;color:#28170e;border-radius:14px;text-decoration:none;font-weight:bold}</style>
<main><h1>Among The City</h1><p>K načtení města potřebuješ připojení k internetu.</p><a href="">Zkusit znovu</a></main></html>`,
    { headers: { 'Content-Type': 'text/html;charset=utf-8', 'Cache-Control': 'no-store' } })));
});
