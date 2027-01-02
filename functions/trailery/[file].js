// The bucket is private. Do not expose arbitrary keys or the alternate social edit.
const cuts = new Map([
  ['mobil-804380734d8e.mp4', 'Among-The-City-1080x1920.mp4'],
]);

// Safari probes the first two bytes and later requests the part being played.
function readRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value);
  if (!match) return null; // Ignore unsupported units and multipart requests.
  const [, from, to] = match;
  const offset = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return offset > end ? { invalid: true } : { offset, length: end - offset + 1 };
}

export async function onRequest({ request, env, params }) {
  const name = cuts.get(params.file);
  if (!name) return new Response(null, { status: 404 });
  const head = request.method === 'HEAD';
  if (!head && request.method !== 'GET') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const bucket = env.TRAILERS;
  const file = await bucket.head(params.file);
  if (!file) return new Response(null, { status: 404 });
  const { size, httpEtag } = file;
  const download = new URL(request.url).searchParams.has('stahnout');
  const headers = new Headers({
    'Content-Type': 'video/mp4',
    'Content-Disposition': (download ? 'attachment' : 'inline') + '; filename="' + name + '"',
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=31536000, immutable, no-transform',
    'ETag': httpEtag,
    'X-Content-Type-Options': 'nosniff',
  });
  const tags = request.headers.get('If-None-Match')?.split(/,\s*/);
  if (tags?.includes(httpEtag) || tags?.includes('*')) return new Response(null, { status: 304, headers });

  const validator = request.headers.get('If-Range');
  const range = !head && (!validator || validator === httpEtag)
    ? readRange(request.headers.get('Range'), size) : null;
  if (range?.invalid) {
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
  }
  if (range) {
    const { offset, length } = range;
    headers.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${size}`);
  }
  headers.set('Content-Length', String(range?.length ?? size));
  if (head) return new Response(null, { headers });
  const object = await bucket.get(params.file, range ? { range } : undefined);
  if (!object) return new Response(null, { status: 404 });
  return new Response(object.body, { status: range ? 206 : 200, headers });
}
