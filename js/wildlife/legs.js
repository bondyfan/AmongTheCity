// Sagittal joint centres, forward and up as fractions of shoulder height.
// Front elbow bends backwards, back knee forwards. The hock and pad turn
// as one link while the two longer links solve the actual paw position.
const plans = {
  roe:  [.126,.092,.032,0xad6a39,0x96633f,0x37291d],
  stag: [.131,.105,.034,0x955734,0x67452e,0x281f1b],
  boar: [.169,.128,.05,0x6a5243,0x44332a,0x251d1a],
  bear: [.19,.177,.10,0x583625,0x3e2418,0x321f18],
  wolf: [.126,.098,.047,0x998e7c,0xddcbb0,0x998c79],
  hare: [.173,.12,.064,0xb68756,0xcfac7e,0xe6cfaa],
  rabbit: [.183,.135,.071,0x96836d,0xb09e89,0xece0d4],
};

function jointPlan(species,front) {
  switch (species) {
    case 'rabbit': return front ? [.31,.65,.205,.41,.353,.229,.37,.09] : [-.414,.648,-.117,.333,-.525,.134,-.283,.078];
    case 'hare': return front ? [.319,.676,.193,.415,.375,.235,.388,.085] : [-.432,.66,-.08,.369,-.55,.14,-.28,.071];
    case 'bear': return front ? [.325,.66,.245,.413,.347,.176,.358,.092] : [-.405,.647,-.321,.378,-.49,.18,-.411,.095];
    case 'boar': return front ? [.304,.671,.235,.437,.323,.222,.314,.067] : [-.369,.677,-.268,.407,-.439,.215,-.387,.062];
    case 'wolf': return front ? [.311,.724,.247,.484,.344,.245,.324,.066] : [-.373,.732,-.263,.463,-.476,.244,-.403,.062];
    default: return front ? [.311,.724,.263,.484,.336,.245,.337,.066] : [-.373,.732,-.274,.463,-.476,.244,-.414,.062];
  }
}

export function legs(species) {
  const [offset,width,shin,upper,lower,pad] = plans[species];
  return Array.from({length:4},(_,i) => {
    const front = i<2, side = i%2 ? 1 : -1;
    const [f,y,k,h,t,r,p,q] = jointPlan(species,front);
    const x = side*offset;
    return {
      front, side, x, f,y,k,h,t,r,p,q, id:6+3*i, width,shin,upper,lower,pad,
      thigh:Math.hypot(y-h,k-f), shank:Math.hypot(h-r,t-k),
      upperRest:Math.atan2(k-f,y-h), lowerRest:Math.atan2(t-k,h-r),
    };
  });
}

export function limb(m,species,leg) {
  const {front,x,f,y,k,h,t,r,p,q,id,width,shin,upper,lower,pad} = leg;
  const hoof = species==='roe' || species==='stag' || species==='boar';
  const w = width * (front ? .86 : 1.07);
  const hops = species==='hare' || species==='rabbit';
  const a = shin * (hops && !front ? 1.24 : 1);
  // Overlap the body at the hip. Blend progressively towards the leg
  // through the haunch to avoid a hard seam as the knee bends.
  const rows = [
    [x*.79,y+w*1.01,f,w*.13,w*.36,upper,0],
    [x*.91,y+w*.51,f,w*.74,w*1.36,upper,[0,id,.36]],
    [x,y,f,w,w*1.55,upper,[0,id,.78]],
    [x*.98,(y+h)/2,(f+k)/2,w*.96,w*1.24,upper,id],
    [x*.94,h,k,w*.57+a*.27,w*.75+a*.38,upper,[id,id+1,.49]],
    [x*.93,h*.67+r*.33,k*.67+t*.33,w*.41+a*.27,w*.55+a*.53,upper,id+1],
    [x*.92,h*.24+r*.76,k*.24+t*.76,a*.88,a*1.22,lower,id+1],
    [x*.92,r,t,a*1.1,a*1.25,lower,[id+1,id+2,.5]],
    [x*.92,(q+r)/2,(p+t)/2,a*.8,a*.95,lower,id+2],
    [x*.92,q,p,a*.99,a*1.13,lower,id+2],
    [x*.92,q*.54,p,a*.76,a*.87,pad,id+2],
  ];
  m.tube(rows,10,true,true);
  const foot = id+2, cx = x*.92;
  if (hoof) {
    for (const s of [-1,1]) {
      m.tube([[cx+s*a*.32,q*1.05,p,a*.41,a*.69,lower,foot],
        [cx+s*a*.42,q*.58,p+a*.49,a*.57,a*1.22,pad,foot],
        [cx+s*a*.48,.013,p+a*.77,a*.59,a*1.45,pad,foot],
        [cx+s*a*.48,0,p+a*.77,a*.59,a*1.45,pad,foot]],7);
    }
    return;
  }
  const length = hops && !front ? (species==='hare' ? .228 : .185) : a*1.44;
  m.oval(cx,q*.563,p+length*.43,a*1.21,q*.566,length,pad,foot);
  if (hops) return;
  for (let i=-1; i<=1; i++) {
    const fx = cx+i*a*.61, forward = p+length*(i ? 1.04 : 1.19);
    m.oval(fx,q*.43,forward,a*.47,q*.43,a*.69,pad,foot,6);
    if (species==='bear') m.tube([[fx,q*.496,forward+.031,.014,.014,0x352d23,foot],
      [fx,.012,forward+.096,.002,.003,0x654e3a,foot]],6);
  }
}

const limit = n => Math.min(1,Math.max(-1,n));
export function placeLeg(leg,bones,stride,lift,tilt,collapse) {
  const {front,id,thigh,shank,p,q,t,r,f,y,upperRest,lowerRest} = leg;
  const c=Math.cos(tilt), s=Math.sin(tilt);
  const across=p+stride-f+(t-p)*c-(r-q)*s;
  const down=y-lift-q-(t-p)*s-(r-q)*c;
  const d=Math.max(.001,Math.hypot(across,down));
  const direction=Math.atan2(across,down);
  const bend=front ? -1 : 1;
  const hip = direction+bend*Math.acos(limit((thigh*thigh + d*d-shank*shank)/(2*d*thigh)));
  const knee = direction-bend*Math.acos(limit((shank*shank + d*d-thigh*thigh)/(2*d*shank)));
  const a=hip-upperRest, b=knee-lowerRest;
  bones[id].rotation.x=a;
  bones[id].rotation.z=-leg.side*.055*collapse;
  bones[id+1].rotation.x=b-a;
  bones[id+2].rotation.x=tilt-b;
}
