export const PATH = '/account/premium/rooms';
export const PROTOCOL = 'atc-rooms-v1';
export const CAPACITY = 8;
export const MAX_FRAME = 16 * 1024;
export const MAX_MESSAGE = 12 * 1024;
export const CHANNELS = Object.freeze(['visits', 'jobs', 'challenges', 'clubs']);
export const WEATHER = Object.freeze(['auto', 'clear', 'rain', 'fog', 'snow']);
export const DEFAULTS = Object.freeze({ weather: 'clear', hour: 16, police: true, traffic: true });
export const plain = o => !!o && typeof o === 'object' && Object.getPrototypeOf(o) === Object.prototype;
export const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(id);
const encoder = new TextEncoder();
export const bytes = s => encoder.encode(s).length;

export function settings(raw) {
  if (!plain(raw) || Object.keys(raw).length !== 4) return null;
  const { weather, hour, police, traffic } = raw;
  if (!WEATHER.includes(weather) || !Number.isInteger(hour) || hour < 0 || hour > 23 ||
      typeof police !== 'boolean' || typeof traffic !== 'boolean') return null;
  return Object.freeze({ weather, hour, police, traffic });
}

// Reject unsafe merges, unbounded nesting, lossy conversions and non-JSON values.
function safe(value, depth) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)) return true;
  if (depth >= 16 || (!Array.isArray(value) && !plain(value))) return false;
  return Object.keys(value).every(key => !['__proto__', 'prototype', 'constructor', 'toJSON'].includes(key)
    && safe(value[key], depth + 1));
}

export function validMessage(channel, payload) {
  try {
    return CHANNELS.includes(channel) && plain(payload) && safe(payload, 0)
      && bytes(JSON.stringify(payload)) <= MAX_MESSAGE;
  } catch { return false; }
}

export function readRoom(raw) {
  if (!plain(raw) || !validId(raw.id) || !validId(raw.region) || !Array.isArray(raw.members) ||
      !raw.members.length || raw.members.length > CAPACITY || typeof raw.isHost !== 'boolean') return null;
  const rules = settings(raw.settings), ids = new Set(), members = [];
  for (const p of raw.members) {
    if (!validId(p?.id) || ids.has(p.id) || typeof p.name !== 'string' || !p.name || p.name.length > 40) return null;
    ids.add(p.id);
    members.push(Object.freeze({ id: p.id, name: p.name }));
  }
  const { id, region, selfId, hostId, isHost } = raw;
  if (!rules || !ids.has(selfId) || !ids.has(hostId) || (isHost && selfId !== hostId)) return null;
  return Object.freeze({ id, region, selfId, hostId, isHost, members: Object.freeze(members), settings: rules });
}
