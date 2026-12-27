// Only the manifest and the station tile. Keep the actual responses for
// loadCity, even with a disabled HTTP cache. Indexing starts in boot.
import { SPAWN } from './config.js';
import { mapUrl, REGIONS } from './regions.js';

const pending = new Map();

export async function fetchCityData(url) {
  const request = pending.get(url);
  if (request) {
    pending.delete(url);
    const blob = await request;
    if (blob) return new Response(blob);
  }
  return fetch(url);
}

export function preparePardubice() {
  const connection = globalThis.navigator?.connection;
  if (connection?.saveData || /2g/.test(connection?.effectiveType)) return () => {};
  const controller = new AbortController();
  const { signal } = controller;
  const requests = new Map();
  function preload(url) {
    const request = fetch(url, { signal, priority: 'low' })
      .then(r => r.ok ? r.blob() : null).catch(() => null);
    requests.set(url, request);
    pending.set(url, request);
    return request;
  }
  function cancel() {
    clearTimeout(timeout);
    controller.abort();
    for (const [url, request] of requests) {
      if (pending.get(url) === request) pending.delete(url);
    }
  }
  const timeout = setTimeout(cancel, 15000);
  async function warm() {
    const blob = await preload(mapUrl('manifest', REGIONS.cz));
    if (!blob || signal.aborted) return;
    const { tiles, tile } = JSON.parse(await blob.text());
    if (signal.aborted || !(tile > 0) || !Array.isArray(tiles)) return;
    const tx = Math.floor(SPAWN.x / tile), tz = Math.floor(SPAWN.z / tile);
    const file = tiles.find(t => t.tx === tx && t.tz === tz)?.f;
    if (file && file.startsWith(REGIONS.cz.map ?? REGIONS.cz.data)) await preload(file);
  }
  warm().catch(cancel).finally(() => clearTimeout(timeout));
  return keep => {
    if (!keep) return cancel();
    // A distant save won't consume the station tile. Expire any leftovers.
    setTimeout(cancel, 30000).unref?.();
  };
}
