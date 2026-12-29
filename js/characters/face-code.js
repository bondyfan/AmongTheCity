// HGF1 column order also defines the v3 save and multiplayer format. Each
// pair of signed steps (-3..3) fits in a single printable character. The
// eighth value is reserved and never accepted from a packet.
export const FACE_COUNT = 50;
export const BODY_COUNT = 4;
// This player preset has its own sculpt on the original adult rig. Keeping
// it out of the cast table prevents civilian spawns and random defaults.
export const FRANK_BODY = 'hg_owen';
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export const neutralFace = () => new Array(FACE_COUNT).fill(0);
export const neutralBody = () => new Array(BODY_COUNT).fill(0);

function pack(values, count) {
  if (!Array.isArray(values) || values.length !== count) return null;
  let text = '';
  for (let i=0; i<count; i+=2) {
    const a=values[i], b=values[i+1];
    if (!Number.isInteger(a) || !Number.isInteger(b) || Math.abs(a)>3 || Math.abs(b)>3) return null;
    text += alphabet[(a+3)*8+b+3];
  }
  return values.some(Boolean) ? text : '';
}
export const packFace = values => pack(values,FACE_COUNT);
export const packBody = values => pack(values,BODY_COUNT);
export const zeroFaceCode = alphabet[27].repeat(FACE_COUNT/2);

export function decodeFaceLook(code) {
  if (code==='4-frank') return {head:FRANK_BODY,body:FRANK_BODY,preset:'frank',face:neutralFace()};
  if (code.startsWith('4-frank-')) {
    const look=decodeFaceLook('3-'+FRANK_BODY.slice(3)+'-'+code.slice(8));
    return look && {...look,preset:'frank'};
  }
  // v5 appends two pairs of body measurements to the same face layout.
  // Uppercase F is reserved for the player preset. Max wire size is 39.
  const shaped = code.startsWith('5-');
  const m = (shaped ? /^5-([a-z]{1,9}|F)-([A-Za-z0-9_-]{27})$/ : /^3-([a-z]{1,9})-([A-Za-z0-9_-]{25})$/).exec(code);
  if (!m) return null;
  const frank = m[1]==='F';
  const body = frank ? FRANK_BODY : 'hg_'+m[1], face = [];
  for (const c of m[2]) {
    const n = alphabet.indexOf(c);
    if (n >= 56 || (n&7) === 7) return null;
    face.push((n>>3)-3,(n&7)-3);
  }
  if (!shaped) return face.some(Boolean) ? {head:body,body,face} : null;
  const proportions=face.splice(FACE_COUNT);
  return proportions.some(Boolean) ? {head:body,body,face,proportions,...(frank && {preset:'frank'})} : null;
}

export function randomFace(values, locks, random = Math.random) {
  return values.map((v,i) => locks?.has(i) ? v : Math.round((random()-random())*3) || 0);
}

// Keep appearance independent of pedestrian selection, clothing and gait.
export function pedestrianFace(seed) {
  let state = (seed ^ 0x7d37ce19) >>> 0;
  return randomFace(neutralFace(),null,() => {
    state = (Math.imul(state,1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  });
}
