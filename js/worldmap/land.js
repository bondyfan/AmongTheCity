import { MAP, greenFill } from '../mapstyle.js';

// The fallback is exactly the group stored by scripts/crops/import.py.
// Only the verified PLOD_NAZE supplement can turn group 1 into wheat.
const groups = [
  '', 'Ozimé obilniny','Obilniny','Ječmen ozimý','Řepka ozimá','Řepka','Kukuřice',
  'Kukuřice na siláž','Mák setý','Mák setý ozimý','Slunečnice','Řepa','Brambory',
  'Luskoviny','Jeteloviny','Hořčice / ředkev','Čirok / proso','Svazenka / pohanka / len',
];
const marsh = {swamp:'Bažina',marsh:'Močál',reedbed:'Rákosina',wet_meadow:'Mokrá louka',
  bog:'Rašeliniště',fen:'Slatiniště',mud:'Bahnitá plocha'};
export const names = {orchard:'Ovocný sad',meadow:'Louka',grassland:'Travnatá plocha',pond:'Rybník',wetland:'Mokřad'};
export const crops = [
  ['all','Všechny plodiny'],['grain','Obilniny'],['wheat','Pšenice'],['maize','Kukuřice'],
  ['rape','Řepka'],['poppy','Mák'],['sunflower','Slunečnice'],['beet','Řepa'],
  ['potatoes','Brambory'],['pulses','Luskoviny'],['forage','Jeteloviny'],['other','Ostatní'],
];
const families = ['', 'grain','grain','grain','rape','rape','maize','maize','poppy','poppy',
  'sunflower','beet','potatoes','pulses','forage','other','other','other'];

// Low contrast against the HUD palette. Texture also distinguishes fields in greyscale.
const ink = {
  grain:['#a98548','grain'], wheat:['#d4aa55','grain'], maize:['#92bd56','rows'],
  rape:['#e8c53f','dots'], sunflower:['#d58737','dots'], poppy:['#b17f98','dots'],
  beet:['#ba7879','rows'], potatoes:['#aa805a','rows'], pulses:['#86a16b','rows'],
  forage:['#859b75','grass'], other:['#978bb7','grain'],
  meadow:['#529760','grass'], grassland:['#678c61','grass'], orchard:['#54ce8f','tree'],
  wetland:['#41c3bc','reed'], pond:['#4fc4ff','wave'],
};

export function describe(a,filter) {
  if (a.t) {
    const name = names[a.t];
    const label = a.t === 'pond' && a.name ? a.name : a.t === 'wetland' ? marsh[a.name] || name : name;
    return {style:a.t, label, detail:label === name ? name : name+' · '+label};
  }
  const kind = (a.value >> 3) & 31;
  const family = families[kind], wheat = /^pšenice/i.test(a.name);
  if (filter !== 'all' && family !== filter && !(wheat && filter === 'wheat')) return null;
  const name = a.name || groups[kind];
  const label = wheat ? 'Pšenice' : family === 'maize' ? 'Kukuřice' : name.split(' (')[0];
  return {style:wheat ? 'wheat' : family, label, detail:name+' · LPIS 2026'};
}

function pattern(g,style,dpr) {
  const [color,shape] = ink[style];
  const tile = document.createElement('canvas');
  const step = shape === 'tree' ? 13 : shape === 'grain' ? 8 : 10;
  tile.width = tile.height = Math.round(step*dpr);
  const c = tile.getContext('2d');
  c.scale(tile.width/step,tile.width/step);
  c.fillStyle = c.strokeStyle = color;
  c.lineCap = 'round';
  c.globalAlpha = shape === 'tree' ? .74 : .42;
  if (shape === 'tree' || shape === 'dots') {
    for (const i of [.25,.75]) {
      c.beginPath(); c.arc(step*i,step*i,shape === 'tree' ? 1.8 : .9,0,Math.PI*2); c.fill();
    }
  } else {
    c.beginPath();
    if (shape === 'grain') {
      c.moveTo(0,8); c.lineTo(8,0);
    } else if (shape === 'rows') {
      c.moveTo(3,0); c.lineTo(3,10); c.moveTo(6,0); c.lineTo(6,10);
    } else if (shape === 'wave') {
      c.moveTo(0,5); c.quadraticCurveTo(2.5,2,5,5); c.quadraticCurveTo(7.5,8,10,5);
    } else {
      c.moveTo(3,4); c.lineTo(5,7); c.lineTo(7,4);
      if (shape === 'reed') {
        c.moveTo(5,7); c.lineTo(5,2); c.moveTo(1,8); c.lineTo(9,8);
      }
    }
    c.stroke();
  }
  return g.createPattern(tile,'repeat');
}

// The legend and the actual parcels share the same colours, line weights and textures.
function fillLand(g,style,dpr,patterns,edge,texture) {
  const color = ink[style][0];
  g.fillStyle = color + (style === 'pond' ? '68' : '48');
  g.fill('evenodd');
  if (!edge) return;
  g.lineWidth = .85*dpr;
  g.strokeStyle = color + '99';
  g.stroke();
  if (texture) {
    if (!patterns.has(style)) patterns.set(style,pattern(g,style,dpr));
    g.fillStyle = patterns.get(style);
    g.fill('evenodd');
  }
}

export function paintSample(canvas,style) {
  const g = canvas.getContext('2d');
  g.fillStyle = style === 'pond' || style === 'water' ? MAP.water :
    style === 'meadow' || style === 'grassland' ? greenFill('grass') : MAP.land;
  g.fillRect(0,0,canvas.width,canvas.height);
  if (style === 'water') return;
  g.globalAlpha = .91;
  g.beginPath();
  g.roundRect(1,1,canvas.width-2,canvas.height-2,10);
  fillLand(g,style,2,new Map(),true,true);
}

// Intersect the actual rings, including holes, to avoid labels in ponds'
// islands or outside a concave field. Same parity rule as canvas fill.
function crossings(a,z,cut) {
  for (const r of [a.o,...(a.i ?? [])]) {
    for (let i=0, j=r.length-1; i<r.length; j=i++) {
      const [x0,z0] = r[j], [x1,z1] = r[i];
      if ((z0>z) !== (z1>z)) cut(x0+(x1-x0)*(z-z0)/(z1-z0));
    }
  }
}

export function contains(a,x,z) {
  let yes = false;
  crossings(a,z,at => { if (x < at) yes = !yes; });
  return yes;
}

function anchor(a,bb) {
  let best = {width:0};
  for (const part of [.5,.32,.68]) {
    const z = bb[1]+(bb[3]-bb[1])*part, cuts = [];
    crossings(a,z,x => cuts.push(x));
    cuts.sort((a,b) => a-b);
    for (let i=1; i<cuts.length; i+=2) {
      const width = cuts[i]-cuts[i-1];
      if (width > best.width) best = {x:cuts[i]-width/2,z,width};
    }
  }
  return best;
}

const order = {meadow:0,grassland:0,orchard:2,wetland:3,pond:4};
export class LandPaint {
  patterns = new Map();
  clear() {
    this.shapes = [];
    this.labels = [];
    this.atms = [];
    this.pins = [];
  }
  constructor() { this.clear(); }
  paint(m,view) {
    this.clear();
    const g = m.offg, s = m.bs, scale = s / m._dpr;
    if (this.dpr !== m._dpr) { this.patterns.clear(); this.dpr = m._dpr; }
    for (const a of [...view.areas,...view.crops]) {
      const bb = a.t ? m._bb(a,a.o) : [a.x0,a.z0,a.x1,a.z1];
      if (!m._visBB(bb) || Math.max(bb[2]-bb[0],bb[3]-bb[1])*scale < 3) continue;
      const title = describe(a,m.crop);
      if (title) this.shapes.push({a,bb,...title});
    }
    this.shapes.sort((a,b) => (order[a.style] ?? 1) - (order[b.style] ?? 1));
    g.save();
    g.globalAlpha = scale < .15 ? .76 : .91;
    for (const shape of this.shapes) {
      const {a,bb,style} = shape;
      const w = (bb[2]-bb[0])*scale, h = (bb[3]-bb[1])*scale;
      g.beginPath();
      m._ring(g,a.o,false,m.bx,m.bz,s);
      for (const hole of a.i ?? []) m._ring(g,hole,false,m.bx,m.bz,s);
      fillLand(g,style,m._dpr,this.patterns,Math.max(w,h) >= 14,Math.min(w,h) >= 14);
      if (h > 18 && w > 30) {
        shape.at = a._mapAnchor ??= anchor(a,bb);
        this.labels.push(shape);
      }
    }
    g.restore();
    this.labels.sort((a,b) => b.at.width-a.at.width);
    this.labels.length = Math.min(140,this.labels.length);
    this.atms = view.atms.filter(({p:[x,z]}) => x>=m._wx0 && x<=m._wx1 && z>=m._wz0 && z<=m._wz1);
  }

  draw(m,g,W,H,k) {
    const d = m._dpr;
    g.save();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    let count = 0;
    if (m.layers.atm && k/d >= .06) {
      g.font = 'bold '+10*d+'px system-ui';
      // ATMs often come in rows. At city scale keep a representative
      // terminal per block, leaving room for the rest of the map.
      const gap = k/d < .4 ? 98*d : 36*d;
      atms: for (const atm of this.atms) {
        const x = W/2+(atm.p[0]-m.cx)*k, y = H/2+(atm.p[1]-m.cz)*k;
        if (x<0 || y<0 || x>W || y>H) continue;
        for (let i=0;i<count;i++) {
          const dx = x-this.pins[i].x, dy = y-this.pins[i].y;
          if (dx*dx+dy*dy < gap*gap) continue atms;
        }
        if (!m._claim(x,y,12*d,11*d)) continue;
        const pin = this.pins[count++] ??= {};
        pin.x=x; pin.y=y; pin.atm=atm;
        g.fillStyle = '#0c2529'; g.strokeStyle = '#65edce'; g.lineWidth = 1.35*d;
        g.beginPath(); g.roundRect(x-9*d,y-8*d,18*d,16*d,4*d); g.fill(); g.stroke();
        g.fillStyle = '#a0ffe9'; g.fillText('Kč',x,y);
        if (count === 40) break;
      }
    }
    this.pins.length = count;
    g.font = '600 '+11*d+'px system-ui';
    g.lineWidth = 3*d; g.strokeStyle = '#121c22de'; g.lineJoin = 'round';
    const start = m._used;
    for (const s of this.labels) {
      if (m._used-start >= 22) break;
      const x = W/2+(s.at.x-m.cx)*k, y = H/2+(s.at.z-m.cz)*k;
      if (x<0 || y<0 || x>W || y>H) continue;
      const width = s.width ??= g.measureText(s.label).width;
      if (s.at.width*k < width+8*d || !m._claim(x,y,width/2+11*d,12*d)) continue;
      g.strokeText(s.label,x,y);
      g.fillStyle = s.style === 'pond' ? '#bde8ff' : s.a.t ? '#bae3c8' : '#f1e4be';
      g.fillText(s.label,x,y);
    }
    g.restore();
  }

  detail(m,sx,sy) {
    if (m.layers.atm) for (const pin of this.pins) {
      if (Math.hypot(pin.x-sx,pin.y-sy) < 12*m._dpr)
        return 'Bankomat'+(pin.atm.name ? ' · '+pin.atm.name : '');
    }
    const k = m.k0*m.zoom;
    const x = m.cx+(sx-m.cv.width/2)/k, z = m.cz+(sy-m.cv.height/2)/k;
    for (let i=this.shapes.length-1; i>=0; i--) {
      const {a,bb,detail} = this.shapes[i];
      if (x>=bb[0] && z>=bb[1] && x<=bb[2] && z<=bb[3] && contains(a,x,z)) return detail;
    }
    return '';
  }
}
