// Original unbranded bodies. Dimensions in metres, nose at negative z.
// Use the same sections for the visible skin, doors, eyes and physics.
export const localCars = ['miniHatch','miniHatch','miniHatch','miniHatch','compactSUV','compactSUV','short4x4','van'];
export const busBlue = 0x208bce;
const paint = [0xf8f8f2,0xe9ebea,0xecede7,0xbac0c3,0x939ea7,0x394550,0x1e2529,
  0xb92821,0x2368a6,0x3c9dad,0xe79726,0xf5f2e7];
export function localPaint(kind, r) {
  if (kind === 'bus') return busBlue;
  if (!profiles[kind]) return null;
  return paint[Math.min(paint.length - 1, Math.floor(r * paint.length))];
}

export const profiles = {
  miniHatch: {
    len:3.62, wid:1.62, wheelR:.285, wheelW:.17, axle:1.20,
    accel:5.7, vmax:43, grip:7.45, mass:.94, plateF:.385, plateR:.46,
    hull:{sh:.84,bw:.9,yA:.34,yB:.8,sts:[
      [-1.81,.25,.58,.72],[-1.71,.19,.68,.89],[-1.45,.16,.76,.96],[-.83,.15,.86,1],
      [.32,.15,.91,1],[1.24,.16,.95,.98],[1.68,.22,.93,.91],[1.81,.27,.87,.82]]},
    green:{baseW:.89,topW:.7,sts:[
      [-.82,.85,.89],[-.17,.88,1.43],[.23,.9,1.49],[.36,.91,1.49],[1.29,.94,1.42],[1.69,.93,.99]],
      segs:['gp','pg','pp','pg','gp']},
  },
  compactSUV: {
    len:4.22, wid:1.78, wheelR:.335, wheelW:.21, axle:1.29,
    accel:6.4, vmax:50, grip:7.6, mass:1.28, driveRear:.32, plateF:.48, plateR:.72,
    hull:{sh:.85,bw:.92,yA:.34,yB:.81,sts:[
      [-2.11,.31,.74,.72],[-2,.24,.87,.9],[-1.7,.21,.94,.97],[-1,.2,1.02,1],
      [.6,.2,1.06,1],[1.52,.21,1.1,.99],[2,.26,1.08,.94],[2.11,.33,1.04,.83]]},
    green:{baseW:.87,topW:.72,sts:[
      [-.93,1.02,1.05],[-.24,1.04,1.59],[.28,1.05,1.63],[.42,1.06,1.63],[1.48,1.09,1.62],[2.03,1.07,1.14]],
      segs:['gp','pg','pp','pg','gp']},
  },
  short4x4: {
    len:3.72, wid:1.68, wheelR:.349, wheelW:.21, axle:1.14,
    accel:5.4, vmax:40, grip:7.1, mass:1.12, driveRear:.5, plateF:.49, plateR:.47,
    hull:{sh:.89,bw:.94,yA:.34,yB:.84,sts:[
      [-1.8,.34,.82,.86],[-1.69,.27,.99,.97],[-1.44,.24,1.03,1],[-.75,.23,1.07,1],
      [1.32,.23,1.08,1],[1.61,.26,1.07,.97],[1.69,.33,1.03,.89]]},
    green:{baseW:.9,topW:.81,sts:[
      [-.72,1.07,1.09],[-.4,1.08,1.67],[.34,1.08,1.73],[.48,1.08,1.73],[1.42,1.08,1.72],[1.61,1.08,1.13]],
      segs:['gp','pg','pp','pg','gp']},
  },
};

export function islandBody(c, { M, greenhouse, flanks, headlamp, taillamp, wipers, plinth, box, cylZ }) {
  const suv = c.kind === 'compactSUV', jeep = c.kind === 'short4x4';
  const gh = greenhouse(c, { sideBack: jeep ? .26 : .48, sideEnd:.14, backTop:.13, cPillar:suv ? 1.15 : 0 });
  flanks(c, gh, { sill:jeep || suv ? .115 : .06 });
  wipers(c, gh);
  const strip = (face,x,y,w,h,mat,eps=.005) =>
    c.d(face,[[x,y],[x+w,y],[x+w,y+h],[x,y+h]],mat,{eps});
  const base = jeep ? .67 : suv ? .645 : .51;
  strip('front',-.39,base,.78,jeep ? .26 : .135,M.gloss);
  c.near(() => {
    if (jeep) for(let i=-3;i<=3;i++) strip('front',i*.102-.025,.695,.05,.195,M.satin,.008);
    else strip('front',-.355,base+.073,.71,.023,M.chrome,.008);
  });
  const lamp = jeep ? .71 : suv ? .72 : .56;
  headlamp(c,.415,jeep ? .684 : suv ? .795 : .71,lamp,lamp+(jeep ? .18 : .09),lamp+.026,lamp+.148,{proj:jeep?1:2,drl:'top'});
  if (jeep) {
    for(const s of [-1,1]) {
      c.detail.add(cylZ(.125,.036,s*.554,.81,-1.785,16),M.dark);
      c.head.add(cylZ(.099,.018,s*.554,.81,-1.802,16),M.lens);
    }
    c.detail.add(cylZ(.322,.224,0,1.025,1.77,22),M.dark);
    c.detail.add(cylZ(.221,.015,0,1.025,1.889,18),M.satin);
  }
  if (suv || jeep) for(const s of [-1,1]) {
    const x = s*(jeep?.558:.53), y = jeep?1.752:1.658;
    c.detail.add(box(.052,.053,1.67,x,y,.57),M.dark);
    for(const z of [-.21,1.35]) c.detail.add(box(.06,.099,.11,x,y-.048,z),M.dark);
  }
  const sill = jeep ? .34 : suv ? .3 : .21;
  strip('front',-.61,sill,1.22,jeep ? .26 : .23,M.dark);
  strip('rear',-.625,sill,1.25,jeep ? .25 : .108,M.dark);
  if (jeep) taillamp(c,.48,.7,.405,.53,.405,.53);
  else if (suv) taillamp(c,.32,.78,.85,.955,.805,.986);
  else taillamp(c,.535,.704,.605,.83,.62,.912);
  plinth(c,false,c.K.plateF);
  plinth(c,true,c.K.plateR);
}
