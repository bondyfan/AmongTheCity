// Plan coordinates are metres in the building's own frame. Keep item indices
// local to one edit session. A stale copy must never replace a newer layout.
export const pieces = {
  sofa: ['Pohovka', 1.86, .86, .87],
  chair: ['Křeslo', .81, .78, .92],
  bed: ['Postel', 1.32, 2.08, .93],
  single: ['Jednolůžko', .86, 1.96, .88],
  table: ['Stolek', .94, .53, .47],
  cabinet: ['Komoda', .91, .44, .85],
  wardrobe: ['Šatní skříň', 1.07, .58, 2.02],
  kitchen: ['Kuchyňka', 1.52, .66, 1.19],
  bookcase: ['Knihovna', .84, .34, 1.87],
  plant: ['Fíkus', .53, .53, 1.37],
  lamp: ['Stojací lampa', .4, .4, 1.66],
  portrait: ['Fotka na stojanu', .85, .42, 1.56],
};
export const finishes = {
  floor: [['Dub', 0xd1a073, 'oak'], ['Ořech', 0x915c3e, 'parquet'], ['Teraco', 0xc3c3b9, 'terrazzo'], ['Koberec', 0x869ba4, 'carpetTile']],
  wall: [['Slonová kost', 0xfff1d9, 'plaster'], ['Šalvěj', 0x91ab9a, 'plaster'], ['Vínová', 0x9d5359, 'plaster'], ['Dýha', 0xc6936d, 'veneer']],
  light: [['Zhasnuto', 0], ['Večerní', .4], ['Běžné', 1], ['Čtení', 2.1]],
};
export const CAP = 36;
const valid = n => Number.isFinite(n) && Math.abs(n) <= 500;
export const validItem = a => !!a && typeof a.type === 'string' && Object.hasOwn(pieces,a.type) &&
  valid(a.u) && valid(a.v) && Number.isInteger(a.r) && a.r >= 0 && a.r <= 3 &&
  (a.stored == null || typeof a.stored === 'boolean') && (a.photo == null ||
  a.type === 'portrait' && typeof a.photo === 'string' && a.photo.length > 0 && a.photo.length <= 160);
export function validLayout(s) {
  return !!s && Object.entries(finishes).every(([key,options])=>Number.isInteger(s[key]) && options[s[key]]) &&
    Array.isArray(s.items) && s.items.length <= CAP && s.items.every(validItem) &&
    s.items.filter(a=>a.type==='portrait' && !a.stored).length <= 4;
}

export function readHome(profile, id, store = () => globalThis.localStorage) {
  if (!profile || !id) return null;
  const key = 'atc:decor:1:' + JSON.stringify([profile,id]);
  try {
    const db = store();
    let raw = db.getItem(key);
    const data = raw == null ? {v:1, floors:{}} : JSON.parse(raw);
    if (data?.v !== 1 || !data.floors || Array.isArray(data.floors) || typeof data.floors !== 'object' ||
        !Object.entries(data.floors).every(([fi,s])=>/^\d{1,3}$/.test(fi) && validLayout(s))) return null;
    return {
      get: fi => data.floors[fi],
      save(fi, next) {
        if (!validLayout(next) || !Number.isInteger(fi) || fi<0 || fi>999) return false;
        try {
          if (db.getItem(key) !== raw) return false;
          const json=JSON.stringify({...data, floors:{...data.floors, [fi]:next}});
          db.setItem(key,json);
          raw=json;
          data.floors[fi]=next;
          return true;
        } catch { return false; }
      },
    };
  } catch { return null; }
}

// Only installed furniture on the visited floor. Never copy a bag, album,
// profile or even a photo id into a room message.
export function visual(home, fi, layout) {
  const {floor,wall,light,items}=layout;
  return {v:1, id:home.id, fi, floor,wall,light,
    items: items.filter(a=>!a.stored).map(({type,u,v,r})=>({type,u,v,r}))};
}
export function guestLayout(snapshot, home) {
  if (snapshot?.v!==1 || snapshot.id!==home?.id || !Number.isInteger(snapshot.fi) ||
      snapshot.fi<0 || snapshot.fi>999 || (home?.flat && snapshot.fi!==home.floor) || !validLayout(snapshot)) return null;
  return visual(home,snapshot.fi,snapshot);
}
