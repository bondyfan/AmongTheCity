// Car IDs are assigned by the garage. No plate, price or entitlement is
// recovered from a model name, a colour, a parking spot or a network ID.
export const rims = { stock:'Původní', five:'Pět paprsků', multi:'Vícepaprskové', bronze6:'Bronz', aero:'Aero', star:'Hvězda' };
export const wraps = { stock:'Bez polepu', ice:'Bílé pruhy', ink:'Černé pruhy', rally:'Rally', flash:'Blesk' };
export const tints = { stock:'Čirá', smoke:'Kouřová', night:'Tmavá' };
export const seats = { stock:'Původní', black:'Černá', grey:'Šedá', beige:'Krémová', tan:'Koňak', wine:'Vínová' };
export const sounds = { stock:'Sériový', bass:'Hlubší', sport:'Sportovní' };
export const pitches = { stock:1, bass:.93, sport:1.06 };

export function plateText(s) {
  if (typeof s !== 'string' || s.length > 16 || /[^a-zA-Z0-9 ]/.test(s)) return null;
  const code = s.replaceAll(' ', '').toUpperCase();
  if (!code) return '';
  if (code.length !== 8 || !/[0-9]/.test(code) || /[GOQW]|CH/.test(code)) return null;
  return code;
}

const choice = (options,key) => typeof key === 'string' && Object.hasOwn(options,key) ? key : 'stock';

// The same whitelist is used on disk, on the preview and for a visitor's
// copy of a garage. Never pass arbitrary input through to a mesh or shader.
export function normalizeAppearance(raw) {
  return {
    plate: plateText(raw?.plate) ?? '',
    paint: typeof raw?.paint === 'string' && /^#[0-9a-f]{6}$/i.test(raw.paint) ? raw.paint.toLowerCase() : '',
    rims: choice(rims,raw?.rims), wrap: choice(wraps,raw?.wrap),
    tint: choice(tints,raw?.tint), seat: choice(seats,raw?.seat), sound: choice(sounds,raw?.sound),
  };
}

export function isStock(style) {
  return !style.paint && !style.plate && [style.rims,style.wrap,style.tint,style.seat,style.sound].every(v=>v==='stock');
}

function storageKey(profile, car) {
  if (typeof profile !== 'string' || !profile || typeof car?.id !== 'string' || !car.id || !car.kind) return null;
  return 'atc:tuning:1:' + JSON.stringify([profile, car.id, car.kind]);
}

function decode(record) {
  if (!record) return normalizeAppearance();
  const data = JSON.parse(record);
  if (data?.v !== 1 || !data.appearance || typeof data.appearance !== 'object') throw Error('Neznámý formát');
  return normalizeAppearance(data.appearance);
}

export function readAppearance(profile,car) {
  const key = storageKey(profile, car);
  try { return decode(key && localStorage.getItem(key)); }
  catch { return normalizeAppearance(); }
}

export function blocked(ctx, car) {
  if (ctx.signal?.aborted || !ctx.profileKey()) return 'Nejdřív se vrať do svého profilu.';
  if (ctx.graphicsApi!=='webgpu') return 'Náhled vozu potřebuje aktivní WebGPU.';
  if (ctx.isBusy() || ctx.player?.boarding || ctx.player?.exiting || ctx.player?.doorAnim || ctx.player?.ragdoll ||
      ctx.game?.jet || ctx.game?.heli || ctx.trains?.riding || ctx.waterPlay?.active)
    return 'Úpravy otevři ve volné hře po skončení akce.';
  const moving = v=>!(Math.hypot(v?.speed ?? 0,v?._lat ?? 0)<=.1);
  if (moving(ctx.game?.car) || (car?.active && moving(ctx.career?.ownedVehicle?.()))) return 'Nejdřív bezpečně zastav.';
  return '';
}

export const invalidPlate = 'Zadej 8 znaků včetně číslice. Bez diakritiky, G, CH, O, Q a W.';

// Take a snapshot before editing. A stale tab must not overwrite a newer
// design, a different owner's car or an unknown future save format.
export function editCar(ctx, fleet, access, id) {
  const profile = ctx.profileKey();
  const car = fleet.listCars().find(c=>c.id===id);
  const key = storageKey(profile, car);
  if (!key) return {error:'Vyber auto, které vlastníš.'};
  let saved, appearance;
  try {
    saved = localStorage.getItem(key);
    appearance = decode(saved);
  } catch { return {error:'Uložené úpravy nejdou načíst. Původní data zůstala zachovaná.'}; }
  return {
    car, appearance,
    save(draft) {
      const owned = fleet.listCars();
      const current = owned.find(c=>c.id===id && c.kind===car.kind);
      if (!current || ctx.profileKey() !== profile) return {error:'Vůz nebo profil se změnil. Otevři tuning znovu.'};
      const reason = blocked(ctx,current);
      if (reason) return {error:reason};
      if (plateText(draft?.plate) === null) return {error:invalidPlate};
      const style = normalizeAppearance(draft);
      if (style.plate && owned.some(c=>c.id!==id && readAppearance(profile,c).plate===style.plate))
        return {error:'Tuhle SPZ už má jiné tvoje auto.'};
      if (!access.premiumStatus().ready) return {error:'Členství teď nelze ověřit. Zkus to později.'};
      if (!access.hasPremium()) return {locked:true};
      if (current.archived) return {error:'Auto je v archivu. Nejdřív ho obnov v garáži.'};
      const encoded = isStock(style) ? null : JSON.stringify({v:1,appearance:style});
      try {
        if (localStorage.getItem(key)!==saved) return {error:'Jinde už jsou novější úpravy. Otevři tuning znovu.'};
        if (encoded) localStorage.setItem(key,encoded);
        else localStorage.removeItem(key);
        if (localStorage.getItem(key)!==encoded) throw Error();
        saved = encoded;
      } catch { return {error:'Úpravy se nepodařilo uložit. Zkontroluj místo v prohlížeči.'}; }
      return {id, appearance:style};
    },
  };
}
