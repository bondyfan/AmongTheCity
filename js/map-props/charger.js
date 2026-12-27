import { part } from '../propkit.js';
import { PANELS, ATLAS_PX } from '../signfaces.js';
import { chargerSite } from './charger/site.js';
import { lead } from './charger/lead.js';

const ink = 0x18212a, enamel = 0xebece6, steel = 0x535f68, mint = 0x4beca2;
const colours = [0x07877e,0x3072ab,0x66a431,0xe56c26];
const models = [
  { half:.19, front:.11, top:1.55, socket:.99, screen:1.29 },
  { half:.26, front:.15, top:1.83, socket:1.08, screen:1.39 },
  { half:.33, front:.18, top:2.04, socket:1.13, screen:1.45 },
];

function finish(meta, rnd) {
  const name = meta?.operator || meta?.name || '';
  if (/^(čez|cez)\b/i.test(name)) return 0xef7228;
  if (/^(pre\b|pražská)/i.test(name)) return 0x2674ba;
  if (/^(e\.?on|tesla|orlen)/i.test(name)) return 0xd83938;
  if (/^ionity/i.test(name)) return 0x67489b;
  if (/^shell/i.test(name)) return 0xf1b828;
  return colours[Math.floor(rnd(2)*colours.length) % colours.length];
}

// Use the blank lower margin of the shared, dimly backlit timetable cell
// for the small white core of the green status lens. No per-post light.
function diffuser(deco, corners) {
  if (!deco?.uv || !deco.quad) return;
  const [x,y,w,h] = PANELS.timetable;
  const start = deco.uv.length;
  deco.quad('timetable',...corners);
  for (let i = start; i < deco.uv.length; i += 2) {
    deco.uv[i] = (x+w/2)/ATLAS_PX;
    deco.uv[i+1] = 1-(y+h-4)/ATLAS_PX;
  }
}

export function draw(sink,x,y,z,h,col,deco,rnd,plaza,f,cell,terrain) {
  const roll = rnd(0);
  const type = /^(ionity|tesla)/i.test(f?.meta?.operator || f?.meta?.name) ? 2 :
    roll < .36 ? 0 : roll < .75 ? 1 : 2;
  const {half,front,top,socket,screen} = models[type];
  const place = chargerSite(x,y,z,h,f,cell,terrain,half,front);
  if (!place) return;
  ({x,y,z,h} = place);
  const c = Math.cos(h), s = Math.sin(h);
  const point = (u,b,v) => [x+c*u+s*v,y+b,z-s*u+c*v];
  const block = (u,b,v,w,t,d,hex) => part(sink,x,y+b,z,h,u,v,w,t,d,...col(hex),true);
  const face = (u,b,v,w,t) => [point(u-w/2,b,v),point(u+w/2,b,v),
    point(u+w/2,b+t,v),point(u-w/2,b+t,v)];
  const panel = (u,b,v,w,t,hex) => sink.quad(...face(u,b,v,w,t).flat(),...col(hex));
  const accent = finish(f?.meta,rnd);
  const body = type === 1 ? 0x374553 : enamel;

  // Folded sheet metal with clipped vertical corners. Only the exposed
  // shoulders and the lid need caps.
  function shell(base,height,w,d,hex,lid = false) {
    const r = .034, rgb = col(hex);
    const rim = [[r-w,d],[w-r,d],[w,d-r],[w,r-d],[w-r,-d],[r-w,-d],[-w,r-d],[-w,d-r]];
    for (let i = 0, j = rim.length-1; i < rim.length; j = i++) {
      const [a,b] = rim[j], [u,v] = rim[i];
      sink.quad(...point(a,base,b),...point(u,base,v),...point(u,height,v),...point(a,height,b),...rgb);
      if (lid) sink.tri(...point(0,height,0),...point(a,height,b),...point(u,height,v),...rgb);
    }
  }

  const compact = type === 0;
  const stem = compact ? .105 : half, depth = compact ? .08 : front;
  block(0,-.10,0,2*stem+.12,.265,2*depth+.12,0x979994);
  shell(.165,.23,stem+.018,depth+.018,ink,true);
  if (compact) {
    shell(.23,.82,stem,depth,steel);
    block(0,.79,0,half*2-.022,.04,2*front-.026,ink);
  }
  shell(compact ? .83 : .23,top-.12,half,front,body);
  shell(top-.12,top-.085,half,front,ink);
  shell(top-.085,top,half,front,accent,true);
  for (const sign of [-1,1]) {
    block(sign*(half-.051),compact ? .84 : .24,front,
      .03,top-(compact ? .97 : .37),.038,accent);
  }

  // A shaded display, segmented battery gauge and small reader. Stagger
  // forward planes by centimetres so that they survive world-space Float32.
  const w = compact ? .216 : .304;
  block(0,screen-.128,front+.01,w+.04,.256,.04,ink);
  if (!compact) block(0,screen+.128,front+.034,w+.062,.032,.136,steel);
  panel(0,screen-.075,front+.05,w,.161,0x183a4b);
  panel(-.01,screen-.036,front+.07,.142,.077,0xc0e2e8);
  panel(.069,screen-.016,front+.07,.016,.037,0xc0e2e8);
  for (let i = 0; i < 4; i++)
    panel(-.058+i*.032,screen-.024,front+.09,.025,.053,i < 3 ? 0x159d70 : 0x345268);
  panel(0,screen-.112,front+.05,.073,.018,steel);
  const lens = top-.104;
  panel(0,lens-.011,front+.021,half*1.12,.022,mint);
  diffuser(deco,face(0,lens-.005,front+.038,half*.74,.01));

  // The lightning mark is visible from both ends of a parking row.
  for (const sign of [-1,1]) {
    const p = (a,b) => point(sign*a,.545+b,sign*(depth+.019));
    const rgb = col(compact || type === 1 ? enamel : accent);
    sink.quad(...p(-.072,-.018),...p(-.018,-.018),...p(.012,.021),...p(-.012,.136),...rgb);
    sink.tri(...p(.012,.021),...p(.056,.136),...p(-.012,.136),...rgb);
    sink.quad(...p(-.047,-.137),...p(.075,.021),...p(.012,.021),...p(-.018,-.018),...rgb);
  }
  if (!compact) {
    // Cooling louvres on the rear service door and a recessed lower grille.
    for (let i = 0; i < 6; i++)
      panel(0,top-.55+i*.046,-front-.02,-half*1.35,.024,ink);
    panel(0,.275,front+.02,half*1.36,.091,ink);
    for (let i = 0; i < 2; i++) panel(0,.29+i*.034,front+.039,half*1.26,.012,steel);
  }
  const side = rnd(1) < .5 ? -1 : 1;
  lead(sink,point,col,side,half,front,socket,.36+.11*rnd(3),accent);
  if (type === 2) lead(sink,point,col,-side,half,front,socket,.36+.11*rnd(4),accent);
}
