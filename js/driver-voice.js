// The car's trip seed identifies a person, but the glass shows a stock
// portrait chosen independently of that seed. Use the same portrait before
// and after the door opens, including when only part of the cast loaded.
import { entry, pool, avatarForRole } from './characters/cast.js';

export function bodyArch(body, fallback) {
  const arch = body?.arch;
  const key = arch?.key ?? arch;
  // makeHuman keeps look.archetype in arch.key even when an explicit avatar
  // of the other sex was supplied. The actual avatar takes precedence.
  const av = body?.avatar;
  const sex = av?.sex ?? arch?.sex ?? (typeof body?.outfit?.fem === 'boolean'
    ? (body.outfit.fem ? 'f' : 'm') : null);
  if (sex !== 'm' && sex !== 'f') return typeof key === 'string' ? key : fallback;
  const age = av?.meta?.age ?? av?.age;
  if (age === 'old') return sex + (key === 'm90' && sex === 'm' ? '90' : '60');
  if (!age && key?.[0] === sex) return key;
  return sex + '30';
}

export function driverArch(car, pid, body = car?._victim) {
  const arch = bodyArch(body);
  if (arch) return arch;
  const key = car?.mesh?.userData?.carState?.born?.dKey;
  // Mirror the stock choice in characters/seated.js whoIs without pulling
  // its renderer into chatter. An unloaded bank still has a stable seat key.
  if (key?.startsWith('@civ')) {
    const n = Number(key.slice(4));
    const sex = n & 1 ? 'f' : 'm';
    const ids = pool(sex, 'adult', 'adult');
    const avatar = ids.length ? entry(ids[((n >> 1) * 5 + 2) % ids.length]) : null;
    return bodyArch({ avatar }, sex + '30');
  }
  if (key === '@police' || key === '@medic') {
    return bodyArch({ avatar: entry(avatarForRole(key.slice(1), 7, 'm')) }, 'm30');
  }
  return ['m30', 'f30', 'm60', 'f60', 'm30', 'f30'][(pid >>> 0) % 6];
}
