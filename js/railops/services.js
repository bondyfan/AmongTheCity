// Representative stopping patterns, not a live timetable. The service stays
// with its train when another map tile reverses the chain under its wheels.
import { consist } from '../railfleet/fleet.js';
import { posAt } from '../expressroute.js';

const prague = 'Praha hlavní nádraží', pardubice = 'Pardubice hlavní nádraží';
const brno = 'Brno hlavní nádraží', trebova = 'Česká Třebová', kolin = 'Kolín';
const core = [prague, 'Praha-Libeň', pardubice];
const moravia = [...core, trebova, brno, 'Břeclav'];
const east = ['Olomouc hlavní nádraží', 'Ostrava-Svinov', 'Ostrava hlavní nádraží', 'Bohumín'];
const lines = {
  comfortjet: ['ČD ComfortJet', 'Villach Hbf', [...moravia, kolin], .55],
  railjet: ['ČD railjet', 'Graz Hbf', moravia, .58],
  pendolino: ['SC Pendolino', 'Bohumín', [...core, ...east], .7],
  rychlik: ['ČD R Svitava', 'Brno hl. n.', [...core, kolin, 'Přelouč', 'Choceň', 'Ústí nad Orlicí',
    trebova, 'Svitavy', 'Březová nad Svitavou', 'Letovice', 'Skalice nad Svitavou', 'Blansko', brno], .46],
  regiojet: ['RegioJet', 'Wien Hbf', [...moravia, kolin], .54],
  ostrava: ['RegioJet', 'Ostrava hl. n.', [...core, kolin, trebova, 'Zábřeh na Moravě', ...east.slice(0,-1)], .54],
  vysocina: ['RegioJet R9', 'Brno hl. n.', [prague, 'Praha-Libeň', kolin, 'Kutná Hora hlavní nádraží',
    'Čáslav', 'Golčův Jeníkov město', 'Světlá nad Sázavou', 'Havlíčkův Brod',
    'Přibyslav', 'Žďár nad Sázavou', 'Křižanov', 'Tišnov', 'Brno-Královo Pole', brno], .54],
};
const variants = { ostrava: 'regiojet', vysocina: 'regiojet' };
const west = 'Praha hl. n.';
const terminus = { rychlik: brno, vysocina: brno, pendolino: 'Bohumín', ostrava: 'Ostrava hlavní nádraží' };
export function endsAt(train, name) {
  return !!train.line && (train.outward ? terminus[train.line] : prague) === name;
}
const trunk = ['comfortjet','pendolino','railjet','regiojet','rychlik','ostrava'];
const south = ['railjet','comfortjet','regiojet','rychlik'];
const northeast = ['pendolino','ostrava'];
const groups = [
  [trunk, 'x', [prague, 'Praha-Libeň', 'Praha-Běchovice', 'Úvaly','Český Brod','Pečky','Velim',
    kolin,'Záboří nad Labem','Řečany nad Labem','Přelouč',pardubice,'Kostěnice','Moravany','Choceň','Ústí nad Orlicí',trebova]],
  [south, 'z', ['Svitavy','Březová nad Svitavou','Letovice','Skalice nad Svitavou','Blansko',brno]],
  [south.slice(0,3),'z',['Brno-Horní Heršpice','Modřice','Vranovice','Šakvice','Břeclav']],
  [northeast,'x',['Zábřeh na Moravě','Mohelnice','Červenka','Olomouc hlavní nádraží','Hranice na Moravě']],
  [northeast,'north',['Studénka','Ostrava-Svinov','Ostrava hlavní nádraží']],
  [['pendolino'],'north',['Bohumín']],
  [['vysocina'],'z',lines.vysocina[2].slice(3,-1)],
];
const byStation = new Map(groups.flatMap(([ids,axis,names]) => names.map(name=>[name,{ids,axis}])));
export function service(id, outward) {
  const [name,end,stops,accel] = lines[id];
  const family = variants[id] ?? id;
  const destination = outward ? end : west;
  return { family, line:id, outward, destination, accel, label:name+' · '+destination,
    only:name=>stops.includes(name) };
}

export function lengthOf(family) {
  return consist(family).reduce((sum,c)=>sum+c.pitch,0);
}

// A station marker is shared by sidings, terminal stubs and through tracks.
// Look along the line, not at the station building or the sign of the chain.
export function corridor(r, st) {
  const group = byStation.get(st.name);
  if (!group || r.len < 1450 || st.s < 135 || r.len-st.s < 135) return null;
  const a=posAt(r,st.s-600), b=posAt(r,st.s+600);
  const x=b[0]-a[0], z=b[1]-a[1];
  if (Math.hypot(x,z)<550) return null;
  let {ids,axis}=group;
  if (st.name===pardubice && (Math.abs(x)<Math.abs(z)*2 ||
      r.stops.some(s=>s.name==='Pardubice-Rosice nad Labem'))) return null;
  if (st.name===kolin) {
    // At Kolín the eastern fork goes south-east to Kutná Hora or
    // turns back north-east towards Přelouč. Use the actual track.
    const [ex,ez]=posAt(r,st.s+Math.sign(x)*3000);
    if ((ex>st.x+1100 && ez>st.z+1550) ||
        r.stops.some(s=>s.name==='Kutná Hora hlavní nádraží')) ids=['vysocina'];
  }
  if (st.name===prague && r.stops.some(s=>s.name==='Praha-Vršovice')) return null;
  return { ids, forward: Math.sign(axis==='north' ? x-z : axis==='z' ? z : x) || 1 };
}

// Prioritise a train actually arriving at the player's platform. Probe the
// approach in metres so a 40 km chain is just as useful as a 3 km one.
export function dispatch(tr,x,z) {
  const candidates=[];
  const occupied=new Set([...tr.trains].map(t=>t.route));
  for(const r of tr._near) {
    if (r.len<1450 || r===tr.reservedR) continue;
    for(const st of r.stops) {
      if (st.served===false) continue;
      const d=Math.hypot(x-st.x,z-st.z);
      if(d>3100) continue;
      const path=corridor(r,st);
      if (!path) continue;
      candidates.push({r,st,...path,score:d-Math.min(r.len,8500)*.023});
    }
  }
  candidates.sort((a,b)=>a.score-b.score);
  const seq=tr._serviceCount??0;
  for(const {r,st,ids,forward} of candidates) {
    if (occupied.has(r)) continue;
    const preferStop=seq%3!==1 && ids.some(k=>lines[k][2].includes(st.name));
    for(let i=0;i<ids.length;i++) {
      const id=ids[(seq+i)%ids.length];
      // The stop in Kolín is also passed at speed by through services.
      const arriving=service(id,true);
      if(preferStop && !arriving.only(st.name)) continue;
      const len=lengthOf(arriving.family);
      // Alternate direction on subsequent rotations even for even-sized lists.
      const firstOut = (seq + Math.floor(seq/ids.length)) % 2 === 0;
      for(const outward of [firstOut,!firstOut]) {
        if ((outward && st.name===prague) || (!outward && st.name===terminus[id])) continue;
        const dir=outward?forward:-forward;
        const behind=dir>0?st.s:r.len-st.s;
        const ahead=r.len-behind;
        if(behind<len+530 || ahead<len*.5+80)continue;
        const s=st.s-dir*Math.min(behind-len-5,650+seq%3*95);
        const [px,pz]=posAt(r,s);
        if(Math.hypot(px-x,pz-z)<500 || Math.hypot(px-x,pz-z)>3500)continue;
        if ([...tr.trains].some(t=>Math.hypot(t.x-px,t.z-pz)<310)) continue;
        const t=tr._spawn(r,s,dir,0,service(id,outward));
        t.approach=st;
        tr._serviceCount=seq+i+1;
        return true;
      }
    }
  }
  return false;
}
