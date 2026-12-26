import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const { buildingWallHex, facadeRows_ } = await import('../js/meshes.js');
const { pragueProfile, pragueCourses, pragueBays } = await import('../js/prague-fronts.js');
const { pragueFar, pragueNear } = await import('../js/prague-relief.js');
const { classify, buildingPlan } = await import('../js/interiors.js');
const { FAMILIES, BAY_PITCH } = await import('../js/typology.js');
const { OLD, stampDistricts } = await import('../js/czech-districts.js');
const { linRGB } = await import('../js/roofs.js');
const { wallTone } = await import('../js/roofdata.js');
const { rnd } = await import('../js/typologycells.js');

function house(kind, seed = 41, L = 15) {
  const [x,z] = kind === 'core' ? [-95755,-6320] : [-93810,-4920];
  return { _id: 55, _cz: (seed << 4) | OLD, lv: 4, h: 13.6, t: 'apartments', r: 'gabled',
    o: [[x,z],[x+L,z],[x+L,z+10],[x,z+10]], _pw: [0,16,16,16] };
}
const profile = f => pragueProfile(f, 'tenement', 'cz');
const variants = new Map();
for (const kind of ['core', 'block']) for (let seed = 1; seed <= 120; seed++) {
  const style = profile(house(kind, seed));
  variants.set(style.order, style);
}

test('Prague composition follows the surveyed footprint, building scale and roof', () => {
  assert.deepEqual([...variants.keys()].sort(), ['baroque','burgher','empire','historicist','secession']);
  const small = { ...house('core'), lv: 2 };
  assert.equal(profile(small).order, 'burgher');
  assert.equal(profile({ ...small, lv: 4, r: 'mansard' }).order, 'baroque');
  assert.equal(profile({ ...house('block'), lv: 2 }).order, 'empire');
  for (const kind of ['core','block']) {
    const a = house(kind), b = { ...a, _id: 124812, o: [...a.o].reverse() };
    for (const f of [a,b]) for (const _ of stampDistricts([f])) {}
    assert.equal(profile(a).kind, kind);
    assert.deepEqual(profile(a), profile(b));
    const plan = buildingPlan(a, [], [a], 217);
    assert.deepEqual(plan.rows.prague, facadeRows_(a, classify(a)).prague);
    assert.ok(plan.rows.prague.order);
  }
});

test('tagged walls retain their paint and material, handmade elevations stay on their original path', () => {
  const f = house('core');
  for (const bm of [2,6]) {
    const masonry = { ...f, bm };
    assert.equal(profile(masonry).wall, wallTone(masonry, rnd(profile(masonry).seed, 0)));
    const paint = { ...masonry, c: '#9e6644' };
    assert.equal(profile(paint).wall, 0x9e6644);
    assert.equal(buildingWallHex(paint), 0x9e6644);
  }
  for (const extra of [{n:'palác Kinských'}, {n:'U Kamenného zvonu'}, {_lm:'tynska-skola'},
    {_brand:'store'}, {sealed:1}, {bm:4}, {bm:5}, {bm:7}]) assert.ok(!profile({...f,...extra})?.order);
  assert.equal(profile({...f,n:'palác Kinských'}).wall, 0xf5b6a1);
  for (const typ of ['office','functional','hall','panel','pavilion']) {
    assert.ok(!pragueProfile(f,typ,'cz')?.classical);
  }
});

function collect(style, L, h, levels, fi, row, doors = [], role = 0, rows = {}) {
  const n = Math.round(L / BAY_PITCH), courses = [], bays = [];
  pragueCourses(style, L,h,levels,fi,role,doors,(...p) => courses.push(p));
  pragueBays(style, L,h,levels,fi,role,row,rows,doors,n,(...p) => bays.push(p));
  return { n, courses, bays };
}

test('five distinct compositions keep the centre or paired wings on both sides of the street front', () => {
  const shapes = new Set();
  for (const style of variants.values()) {
    const { bays } = collect(style, 13.5, 3.4, 4, 1, FAMILIES.tenement);
    shapes.add(JSON.stringify(bays.map(b => b.slice(0,5))));
    for (const [x,y,w,h,d,c] of bays) {
      assert.ok(bays.some(([a,b,u,v,t,k]) => Math.abs(x+a-13.5)<1e-6 &&
        b===y && u===w && v===h && t===d && k===c), style.order);
    }
  }
  assert.equal(shapes.size, 5);
});

test('course splits and window trim fit the budget, the storey and every real pane', () => {
  for (const style of variants.values()) for (const L of [3.8,4.2,6.8,10.1,13.4,16,19,23.5,31,44,55,89,109]) {
    for (const h of [2.35,3.2,4.1]) for (const levels of [2,5]) for (let fi=0;fi<levels;fi++) {
      for (const row of [FAMILIES.tenement,FAMILIES.block,FAMILIES.house,FAMILIES.civic,FAMILIES.brick]) {
        const { courses, bays, n } = collect(style,L,h,levels,fi,row);
        const size = courses.reduce((s,p) => s + Math.ceil(p[2]/5.5), bays.length);
        assert.ok(size <= 36, [style.order,L,fi,size]);
        const pw = L/n;
        for (const p of courses.concat(bays)) {
          const [x,y,w,v,d] = p;
          assert.ok(p.every(Number.isFinite) && w>0 && v>0 && d>0 && d<=.33);
          assert.ok(x-w/2>=-1e-7 && x+w/2<=L+1e-7 && y-v/2>=-1e-7 && y+v/2<=h+1e-7);
          const cx = (Math.floor(x/pw)+.5)*pw;
          assert.ok(y+v/2<=row.band[0]*h+1e-7 || y-v/2>=row.band[1]*h-1e-7 ||
            Math.abs(cx-x)>=(w+pw*row.frac)/2-1e-7, [style.order,L,h,fi,p]);
        }
      }
    }
  }
});

test('multiple doors, shops, party walls and blank window bays keep their clearance', () => {
  const doors = [{t:.025,w:1.1},{t:.34,w:2},{t:.81,w:2.1}];
  for (const style of variants.values()) {
    const L = 27;
    const { courses,bays } = collect(style,L,3.1,4,0,FAMILIES.tenement,doors);
    assert.equal(courses.length, 3);
    for (const [x,,w] of courses.concat(bays)) for (const d of doors) {
      assert.ok(Math.abs(x-L*d.t) >= (w+d.w)/2+.05);
    }
    const shop = collect(style,L,3.1,4,0,FAMILIES.store,doors,1);
    assert.equal(shop.courses.length, 0);
    assert.ok(shop.bays.every(([,y,,v]) => y+v/2<=3.1*FAMILIES.store.band[1]));
    const shared = collect(style,L,3.1,4,1,FAMILIES.tenement,[],5);
    assert.deepEqual(shared.bays.concat(shared.courses), []);
    const blank = collect(style,L,3.1,4,1,FAMILIES.house,[],0,{blank:[1,1,1,1]});
    assert.ok(blank.bays.every(([x]) => Math.abs(x%2.7-1.35)>.6));
  }
});

test('every far course matches a near attachment and disappears with its support', () => {
  const L=16, y0=220, sH=3.25, storeys=4, n=Math.round(L/BAY_PITCH);
  for (const style of variants.values()) {
    const f=house(style.kind,style.seed,L);
    const rows={ ...facadeRows_(f,classify(f)), prague: style };
    const ent={i:0,t:.5,w:1.8}, roles=[0,5,5,5], tris=[];
    pragueFar({triFacing:(...t)=>tris.push(t)}, f, {rows,ent,roles,y0,sH,storeys});
    const near=[], plan={ring:f.o,rows,y0,sH,storeys,entrance:ent};
    for (let fi=0;fi<storeys;fi++) {
      const anchors=Array.from({length:n},()=>({}));
      pragueNear(plan,0,0,fi,true,n,anchors,1);
      const pieces=anchors.flatMap(a=>a.dress??[]);
      assert.ok(pieces.length<=36 && pieces.every(d=>d.kind==='ext' && d.pin));
      near.push(...pieces);
      const damaged = anchors.map(() => ({}));
      const missing = anchors.findIndex(a=>a.dress?.length);
      assert.ok(missing >= 0);
      damaged[missing] = null;
      pragueNear(plan,0,0,fi,true,n,damaged,1);
      assert.deepEqual(damaged.flatMap(a=>a?.dress??[]),
        anchors.flatMap((a,k)=>k===missing ? [] : a.dress??[]));
    }
    assert.ok(tris.length>=8 && tris.length<=12);
    for (let i=0;i<tris.length;i+=2) {
      const [x,lo,z,X] = tris[i], hi = tris[i][7];
      const [r,g,b] = tris[i].slice(12);
      const match = near.filter(d=>{
        const color=linRGB(d.col);
        return Math.abs(d.y-d.hy-lo)<1e-6 && Math.abs(d.y+d.hy-hi)<1e-6 &&
          Math.abs(f.o[0][1]-z-2*d.hz)<1e-6 &&
          Math.abs(color[0]-r)+Math.abs(color[1]-g)+Math.abs(color[2]-b)<1e-6 &&
          d.x>=x && d.x<=X;
      });
      assert.equal(match.length, Math.ceil((X-x)/5.5));
      assert.ok(Math.abs(match.reduce((sum,d)=>sum+2*d.hx+.005,0)-(X-x))<1e-6);
    }
  }
});
