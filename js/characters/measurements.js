// The reference mass is a visual calibration of each dressed model.
export const AGE = [15,60];
export const SHAPE = [-3,3];
export const CM = [140,200];
export const KG = [45,150];
const density = {slim:19,regular:23,broad:27,full:32};
const clamp = (x,[lo,hi]) => Math.max(lo,Math.min(x,hi));

export function standardSize(body) {
  const cm = clamp(Math.round((body.height || 1.76)*100), CM);
  const kg = clamp(Math.round((density[body.build] ?? 23)*(cm/100)**2), KG);
  const age=clamp(Math.round(body.ageYears || 30),AGE);
  return {cm,kg,age,bust:0,seat:0};
}

export function fullness(body, size) {
  if (!size) return 0;
  const base = standardSize(body);
  const ratio = size.kg / base.kg * (base.cm / size.cm)**2;
  return Math.tanh(Math.log(ratio)*1.3);
}

// v7 leaves room for five measurements, a haircut and a nine-letter identity
// in the existing 39-byte packet. 17 base-seven steps fit in 48 exact bits.
const digits='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export function packMeasures(face, {cm,kg,age,bust=0,seat=0}) {
  if (age<18 && (bust || seat)) return '';
  let meta=0;
  for (const [v,[lo,hi]] of [[age,AGE],[cm,CM],[kg,KG],[bust,SHAPE],[seat,SHAPE]]) {
    if (!Number.isInteger(v) || v<lo || v>hi) return '';
    meta=meta*(hi-lo+1)+(v-lo);
  }
  let code='';
  for (let i=0;i<50;i+=17) {
    let n=0, chunk='';
    for (const step of face.slice(i,i+17)) n=n*7+(step+3);
    for (let j=0;j<8;j++, n=Math.floor(n/64)) chunk=digits[n%64]+chunk;
    code+=chunk;
  }
  // 46 * 61 * 106 * 7 * 7 combinations fit into four more digits.
  for (let shift=18;shift>=0;shift-=6) code+=digits[(meta>>shift)&63];
  return code;
}

export function unpackMeasures(code) {
  const face=[];
  for (let i=0;i<24;i+=8) {
    let n=0;
    for (const digit of code.slice(i,i+8)) n=n*64+digits.indexOf(digit);
    const chunk=[];
    for (let j=0;j<(i===16 ? 16 : 17);j++, n=Math.floor(n/7)) chunk.unshift(n%7-3);
    if (n) return null;
    face.push(...chunk);
  }
  let meta=0;
  for (const digit of code.slice(24)) meta=meta*64+digits.indexOf(digit);
  function take([lo,hi]) {
    const span=hi-lo+1, v=lo+meta%span;
    meta=Math.floor(meta/span);
    return v;
  }
  const seat=take(SHAPE), bust=take(SHAPE), kg=take(KG), cm=take(CM), age=take(AGE);
  if (meta || (age<18 && (seat || bust))) return null;
  return {face,size:{age,cm,kg,bust,seat}};
}
