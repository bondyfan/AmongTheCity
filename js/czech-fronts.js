// Detail for the near, destructible shell. Everything is expressed in the
// wall's own coordinates. A side street therefore works at any compass angle.
import { onMiru } from './miru.js';
import { district, shoppingStreet, styleSeed, OLD, ESTATE, VILLAGE, SUBURB, WORKS } from './czech-districts.js';

const stone = [0xe8dfce,0xd7d0c3,0xf1eada,0xd8c6ae,0xe7d7be];
const iron = [0x424945,0x555b58,0x6a5548,0x4a4b4c];
const panel = [0x8e5144,0x627678,0xb9925d,0x778679,0x627799];

// Keep one or two street elevations per building. The entrance is the best
// evidence of which way a house faces. Never hang details on a shared edge.
export function streetEdges(plan, rows) {
  if (!plan._cz || plan.brand || plan.facades === false || plan.typ === 'church') return null;
  if (plan._streetEdges) return plan._streetEdges;
  const ring = plan.ring, ent = plan.entrance?.i;
  const edges = [];
  for (let i=0; i<ring.length; i++) {
    if (rows.party?.[i]) continue;
    const a=ring[i], b=ring[(i+1)%ring.length], L=Math.hypot(b[0]-a[0], b[1]-a[1]);
    if (L < 3.8) continue;
    const dx=b[0]-a[0], dz=b[1]-a[1];
    let score=L+(i===ent ? 1000 : 0);
    if(plan._sq) {
      const x=plan._sq[0]-(a[0]+b[0])/2, z=plan._sq[1]-(a[1]+b[1])/2;
      score+=65*Math.abs(dx*z-dz*x)/(L*Math.max(1,Math.hypot(x,z)))-Math.hypot(x,z);
    }
    edges.push({ i, score });
  }
  edges.sort((a,b) => b.score-a.score);
  const front = new Set(edges.slice(0,2).map(e => e.i));
  // The surveyed avenue has several short, collinear storefronts per lot.
  // Keep the entire shop elevation where it has been manually specified.
  for (const {i} of edges) {
    const a=ring[i], b=ring[(i+1)%ring.length];
    if (onMiru(a[0],a[1],15) && onMiru(b[0],b[1],15) && Math.abs(b[0]-a[0])>3)
      front.add(i);
  }
  plan._streetEdges = front;
  return front;
}

// One course is never wider than a few metres. A blast can remove a piece
// without knocking a whole 50 m facade off the building.
export function dressEdge(plan, edge, L, door, put) {
  const seed = styleSeed(plan), zone = district(plan);
  const cap = plan.top - plan.y0, h = plan.sH;
  if (cap < 2.8 || L > 90) return;
  const trim = stone[seed % stone.length], metal = iron[seed % iron.length];
  const course = (y, height, d, col) => {
    const n = Math.ceil(L / 5.5), w = L/n;
    for (let i=0; i<n; i++) put((i+.5)*w, y, w-.006, height, d, col);
  };
  if (zone === OLD && !plan.nova) {
    // A recessed wooden threshold behind a stepped stone portal. Leave
    // the opening and its lintel clear even when the street slopes.
    if (door && door.w+.55<L && door.h+.28<cap) {
      const {c,w,h:top}=door;
      for(const side of [-1,1]) {
        const x=c+side*(w*.5+.105);
        put(x,top/2,.21,top,.185,trim);
        put(x,.285,.28,.57,.235,0x867969);
        put(x,top-.12,.285,.135,.245,trim);
      }
      put(c,top+.085,w+.44,.17,.184,trim);
      put(c,top+.21,w+.6,.092,.33,trim);
      put(c,top+.065,.235,.25,.245,0xe7d9bf);
    }
    if (plan._sq) {
      for (const [a,b] of door ? [[0,door.c-door.w/2],[door.c+door.w/2,L]] : [[0,L]]) {
        if(b-a<.4) continue;
        const n=Math.ceil((b-a)/2.45),w=(b-a)/n;
        for(let i=0;i<n;i++) put(a+(i+.5)*w,.21,w-.015,.42,.074,seed%2?0x887d70:0x938a7d);
      }
      course(cap-.057,.087,.32,0x625e55);
    }
    course(cap-.18,.23,.22,trim);
    course(cap-.39,.085,.14,trim);
    if (plan.storeys > 1 && !plan.sign) course(h+.085,.14,.15,trim);
    // Shallow corner pilasters frame the shop or townhouse.
    if (L > 6 && L < 26) for (const x of [.16,L-.16]) {
      if (door && Math.abs(door.c-x) < door.w/2+.24) continue;
      for (let j=0; j<Math.min(plan.storeys,6); j++)
        put(x,(j+.5)*h,.24,h-.04,.075,trim);
    }
  } else if (zone === ESTATE && plan.typ === 'panel') {
    // Coloured insulation up the end of the slab. Allow for a doorway.
    const accent = panel[seed % panel.length];
    const x = door && door.c < L/2 ? L-.16 : .16;
    for (let j=0; j<Math.min(plan.storeys,16); j++)
      put(x,(j+.5)*h,.285,h-.018,.046,accent);
    if (door && door.w+.6 < L) put(door.c,2.88,door.w+.55,.145,.83,accent);
    return;
  } else if (zone === VILLAGE || zone === SUBURB) {
    course(cap-.105,.14,.18,zone === VILLAGE ? 0x665144 : 0x384043);
  } else if (zone === WORKS) {
    course(cap-.27,.36,.105,panel[seed % panel.length]);
    return;
  } else if (!shoppingStreet(plan)) return;
  // Zinc rainwater pipe, sleeves and darker cast-iron boot. Avoid the door.
  const x = (seed+edge)%2 ? .11 : L-.11;
  if (door && Math.abs(door.c-x) < door.w/2+.2) return;
  const top = cap-.15, bottom = .24, n = Math.ceil((top-bottom)/3.3);
  for (let j=0; j<n; j++) {
    const span = (top-bottom)/n, y = bottom+span*j;
    put(x,y+span/2,.095,span,.132,metal);
    if (j) put(x,y,.132,.075,.16,0x85857c);
  }
  put(x,.61,.12,.76,.158,0x393834);
}

export function dressWindow(plan, fi, pw, w, low, high, shop, put) {
  const zone = district(plan), seed = styleSeed(plan);
  const traditional = zone === OLD, modern = zone === SUBURB;
  const trim = plan.rows?.joinery?.sill ?? (modern ? 0x43494b : stone[seed % stone.length]);
  const t = Math.min(.113,(pw-w)*.46);
  if (t <= .027 || fi >= 5 || pw < 1.45) return;
  if (shop) {
    for (const side of [-1,1]) put(side*(w+t)/2,(low+high)/2,t,high-low,.093,iron[seed % 4]);
    put(0,low-.054,w+.1,.108,.13,0x454947);
    put(0,high+.05,w+.1,.10,.155,iron[seed % 4]);
    return;
  }
  if (!traditional && !modern && zone !== VILLAGE) return;
  put(0,low-.053,Math.min(pw-.04,w+.32),.106,.194,trim);
  if (traditional || (zone === VILLAGE && seed%3===0)) {
    for (const side of [-1,1]) put(side*(w+t)/2,(low+high)/2,t,high-low,.064,trim);
    put(0,high+.078,Math.min(pw-.05,w+.32),.156,.116,trim);
    if (traditional && plan._sq && fi >= 1 && (seed & 2)) {
      // A shaped apron and two brackets carrying the projecting sill.
      for(const side of [-1,1]) put(w*.39*side,low-.19,.135,.19,.128,trim);
      put(0,low-.28,w*.63,.27,.055,trim);
    }
    if (traditional && fi === 1 && seed%4!==0) {
      put(0,high+.196,Math.min(pw-.02,w+.52),.08,.214,trim);
      put(0,high+.089,.19,.23,.15,0xeee7d9);
    }
  }
}
