import { validateRoute } from '../routes/validation.js';
import { validRun } from './race.js';

export const PATH = '/account/challenges/';
export const MAX_BYTES = 768 * 1024;
export const validId = id => typeof id === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);

export function fields(obj, keys) {
  return obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k));
}

export function readChallenge(raw) {
  if (!fields(raw, ['v', 'id', 'route', 'ghost']) || raw.v !== 1 || !validId(raw.id)) return null;
  const route = validateRoute(raw.route);
  if (!route || (raw.ghost !== null && !validRun(route, raw.ghost))) return null;
  return { v: 1, id: raw.id, route, ghost: raw.ghost };
}

// Bound the actual stream, even for compressed or chunked requests/responses.
export async function readJson(message, limit = MAX_BYTES) {
  if (!/^application\/json(?:;|$)/i.test(message.headers.get('content-type')) ||
      Number(message.headers.get('content-length')) > limit || !message.body) return null;
  const reader = message.body.getReader(), decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0, text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) return null;
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch { return null; }
  finally { reader.cancel().catch(() => {}); }
}

export function challengeId(text, location) {
  if (typeof text !== 'string' || text.length > 1024) return null;
  const value = text.trim();
  if (validId(value)) return value;
  const base = location.origin + location.pathname + '#vyzva/';
  // Invitations copied before the landing page still use the site root.
  const legacy = location.origin + '/#vyzva/';
  const id = value.startsWith(base) ? value.slice(base.length) :
    location.pathname === '/hra' && value.startsWith(legacy) ? value.slice(legacy.length) :
    value.startsWith('#vyzva/') ? value.slice(7) : null;
  return validId(id) ? id : null;
}

export function challengeLink(id, location) {
  return validId(id) ? location.origin + location.pathname + '#vyzva/' + id : null;
}
