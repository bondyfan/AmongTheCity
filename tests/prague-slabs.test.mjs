import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { stampDistricts, ESTATE } from '../js/czech-districts.js';
import { stampPartyWalls } from '../js/partywalls.js';
import { decodeMap } from '../js/mapcodec.js';
import { buildingPlan, classify, streetPlan, planToWorld } from '../js/interiors.js';
import { pragueProfile, pragueCourses, pragueBays } from '../js/prague-fronts.js';
import { facadeRows, edgeRoles, rowFor, BAY_PITCH } from '../js/typology.js';
import { shellPieces, emitBalconies } from '../js/pieces.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { pragueFar, pragueNear }=await import('../js/prague-relief.js');
const { buildingWallHex }=await import('../js/meshes.js');
const { BuildingModel }=await import('../js/destructible.js');
const { PanelHouse }=await import('../js/panel-house.js');
const { Scene }=await import('three');

const x=-88940,z=1070;
const slab=(seed=5418627,len=72.4)=>({
  o:[[x,z],[x+len,z],[x+len,z+12],[x,z+12]],
  t:'apartments',r:'flat',lv:9,h:29.1,_id:150996994,_cz:seed*16+ESTATE,
});
const roads=[{d:1,t:'residential',p:[[x-10,z-8],[x+120,z-8]]}];
const styles=[5418627,7899745,26775362].map(s=>pragueProfile(slab(s),'panel','cz'));
const courses=(style,L,h,fi,role,doors)=>{
  const parts=[];
  pragueCourses(style,L,h,9,fi,role,doors,(...p)=>parts.push(p));
  return parts;
};

test('one scheme per surveyed slab, preserving map colours and the Prague boundary',()=>{
  const a=slab(), b=slab(22);
  b.o=b.o.map(([u,v])=>[u+72.4,v]);
  b._id++;
  stampPartyWalls([a,b]);
  for (const _ of stampDistricts([a,b],roads)) {}
  assert.ok(a._slab && a._slab===b._slab);
  assert.deepEqual(facadeRows(a,'flats').prague,facadeRows(b,'flats').prague);
  assert.equal(buildingWallHex({...a,c:'#927a66'}),0x927a66);
  for (const f of [{...a,sealed:1},{...a,_brand:{}},{...a,y:2},{...a,o:[[0,0],[12,0],[0,9]]}])
    assert.equal(pragueProfile(f,'panel','cz'),null);
  assert.equal(pragueProfile(a,'panel','mahe'),null);
  assert.equal(new Set(styles.map(s=>JSON.stringify(courses(s,12,3,3,2,[]).map(p=>p.slice(0,4))))).size,3);
  assert.equal(new Set(styles.map(s=>JSON.stringify(courses(s,54,3,0,0,[{t:.5,w:2}]).map(p=>p.slice(0,4))))).size,3);
});

test('insulation stays within each storey and out of panes, shopfronts and every doorway',()=>{
  for (const style of styles) for (const L of [3.8,7.3,14,18.9,54,72.4,92.1,102,110]) {
    const n=Math.round(L/BAY_PITCH), pitch=L/n;
    const doors=(L>91 ? [.1,.3,.5,.7,.9] : L>51 ? [1/6,.5,5/6] : [.5]).map(t=>({t,w:2}));
    for (const h of [2.35,3.15]) for (const fi of [0,1,4,8]) for (const role of [0,1,2,5]) {
      const list=courses(style,L,h,fi,role,doors);
      assert.ok(list.reduce((count,p)=>count+Math.ceil(p[2]/5.5),0)<=36,'fits the attachment budget');
      if (role===5 || role===1 && !fi) assert.equal(list.length,0);
      if (!fi && role===0) assert.ok(list.length>=doors.length*2);
      for (const [u,y,w,H,d,col] of list) {
        assert.ok([u,y,w,H,d,col].every(Number.isFinite));
        assert.ok(w>0 && H>0 && d>0 && u>=w/2 && u+w/2<=L && y>=H/2 && y+H/2<=h);
        if (!fi) for (const door of doors) {
          const free=Math.abs(u-door.t*L)-(w+door.w)/2;
          assert.ok(free>0,'full-height clearance');
          if(d>.07) assert.ok(free>.68,'reserve space for door plates');
        }
        if (role===2 || y+H/2<=h*.2 || y-H/2>=h*.84) continue;
        for (let i=0;i<n;i++) {
          const c=(i+.5)*pitch;
          if (!fi && doors.some(e=>Math.abs(c-e.t*L)<(pitch+e.w)/2)) continue;
          assert.ok(Math.abs(c-u)>(w+.64*pitch)/2,'clear even for a mapped glass facade');
        }
      }
    }
  }
});

test('all three stair bands line up across both mesh tiers, even above floor six',()=>{
  const f=slab(), p=buildingPlan(f,roads,[f],211), rows=p.rows, ent=p.entrance;
  assert.equal(ent.i,0);
  assert.equal(p.block.entrances.length,3);
  const n=Math.round(ent.len/BAY_PITCH), roles=edgeRoles(f.o,rows,ent.i);
  const faces=[];
  pragueFar({triFacing:(...t)=>faces.push(t)},f,{...p,ent,entries:p.block.entrances,roles});
  assert.ok(faces.length<400);
  for (let fi=1;fi<p.storeys;fi++) {
    const hosts=Array.from({length:n},()=>({}));
    pragueNear(p,0,0,fi,true,n,hosts,1);
    const piers=hosts.flatMap(o=>o.dress??[]).filter(q=>q.hy>p.sH*.45);
    assert.equal(piers.length,6);
    for (const q of piers) {
      assert.ok(faces.some(t=>Math.abs((t[0]+t[3])/2-q.x)<.001 &&
        Math.abs((t[1]+t[7])/2-q.y)<.001 && Math.abs(t[2]-q.z)<.06));
    }
    const bays=[];
    pragueBays(rows.prague,ent.len,p.sH,p.storeys,fi,0,rowFor(rows,fi,p.storeys,0),
      rows,p.block.entrances,n,(u)=>bays.push(Math.floor(u*n/ent.len)));
    assert.ok(bays.every(i=>!rows.balc[i%4]));
  }
});

test('rail fittings follow the original weak infills in the drive-by and interactive shells',()=>{
  const patterns=new Set();
  for (const style of styles) {
    const f=slab(style.seed), p=buildingPlan(f,roads,[f],211), street=streetPlan(f,roads,[f],211);
    const without={...p,_rows:null,rows:{...p.rows,prague:null}};
    const original=shellPieces(without), live=shellPieces(p);
    const structural=({dress,...piece})=>piece;
    assert.deepEqual(live.map(structural),original.map(structural));
    const cheap=Object.assign([],{_seed:p.id,_seq:0});
    emitBalconies(cheap,{...street,wallHex:p.pal.trim},street.rows,true);
    const rail=p=>p.balcony && p.kind==='rail';
    const driving=cheap.filter(rail), fitted=live.filter(rail);
    assert.equal(driving.length,fitted.length);
    assert.ok(fitted.length>0);
    for (let i=0;i<live.length;i++) if (rail(live[i])) {
      const a=live[i], prev=original[i].dress??[], extra=a.dress.slice(prev.length);
      assert.deepEqual(a.dress.slice(0,prev.length),prev);
      assert.ok(a.weak && extra.length>=1 && extra.length<=3);
      assert.ok(extra.every(p=>p.pin && p.kind==='ext'));
      assert.ok(!prev.some(p=>p.screen) || extra.every(p=>p.y+p.hy<a.y+.53));
    }
    for (let i=0;i<fitted.length;i++)
      assert.ok(fitted[i].dress.some(d=>d.x===driving[i].dress.at(-1).x && d.y===driving[i].dress.at(-1).y));
    const part=driving[0].dress.at(-1);
    patterns.add([part.hx,part.hy].join(','));
  }
  assert.equal(patterns.size,3);
});

test('real Prague tile covers all three designs, including neighbouring sections and angled fronts',()=>{
  const data=decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/-19_0.atc',import.meta.url))));
  const bs=data.buildings, schemes=new Set(), sections=new Map();
  bs.forEach((f,i)=>f._id=i+1);
  stampPartyWalls(bs);
  for (const _ of stampDistricts(bs,data.roads)) {}
  let count=0, joined=0;
  for (const f of bs) {
    const profile=facadeRows(f,classify(f)).prague;
    if (profile?.kind!=='slab') continue;
    count++;
    schemes.add(profile.seed%3);
    if (f._slab) {
      if (sections.has(f._slab)) {
        joined++;
        assert.equal(profile.seed,sections.get(f._slab));
      }
      sections.set(f._slab,profile.seed);
    }
  }
  assert.ok(count>300 && joined>30);
  assert.equal(schemes.size,3);
  for (const [a,b] of [[-88958.8,1065.7],[-89117,974.8],[-88986.3,505.2]]) {
    const f=bs.find(f=>f.o[0][0]===a && f.o[0][1]===b);
    const local=data.roads.filter(r=>r.p.some(([u,v])=>Math.hypot(u-a,v-b)<110));
    const p=buildingPlan(f,local,bs,300);
    assert.equal(p.rows.prague.kind,'slab');
    assert.equal(p.block.entrances.length,3);
    const pieces=shellPieces(p);
    const near=pieces.reduce((sum,p)=>sum+(p.dress?.length??0),0);
    assert.ok(near>0 && near<pieces.length*.55);
    for (const item of pieces) for (const d of item.dress??[])
      assert.ok([d.x,d.y,d.z,d.hx,d.hy,d.hz,d.yaw,d.col].every(Number.isFinite));
  }
});

function model() {
  const f=slab(), p=buildingPlan(f,roads,[f],211);
  p.cells={atlas:null,pin:[.0625,.9375]};
  const m=new BuildingModel(new Scene(),f,p,{}, {shellOnly:true});
  m.addShell();
  return m;
}

test('a destroyed rail removes its cladding from the same instance batch',()=>{
  const m=model();
  try {
    const index=m.pieces.findIndex(p=>p.balcony && p.kind==='rail' && p.dress?.length);
    assert.ok(index>=0);
    const rail=m.pieces[index], before=m._shell.count;
    m._destroy(index,0,0,0,1,0,false,false);
    m._dirty=true;
    m.sync();
    assert.equal(before-m._shell.count,1+rail.dress.filter(d=>!d.screen).length);
    assert.equal(m.pieces.filter(p=>p.dead).length,1);
  } finally { m.dispose(); }
});

test('Prague portals remain operable and the cab still reaches the last landing',()=>{
  const m=model(), p=m.plan;
  try {
    m.ensureInterior();
    const house=m.house=new PanelHouse(m,new Map());
    const player={y:p.floors[0].y,vy:0}, place=(u,v)=>{player.pos=planToWorld(p.fr,u,v,{})};
    const tick=n=>{for(let i=0;i<n;i++)house.step(1/60,player,[])};
    house.show(0,true);
    const entries=p.floors[0].doors.filter(d=>d.entry);
    assert.equal(entries.length,3);
    for (const d of entries) {
      place(d.u,d.v-1);
      assert.equal(house.near(player).d,d);
      house.use(player,'use');
      tick(60);
      assert.equal(house.opening(d),1);
      for (let i=-10;i<=10;i++) {
        const q=planToWorld(p.fr,d.u,d.v+i*.05,{});
        const dest={...q};
        m.pushOut(q,.38,player.y+.49,player.y+1.72);
        assert.ok(Math.hypot(q.x-dest.x,q.z-dest.z)<.002,'no collision through the open portal');
      }
    }
    place(p.core.liftU,p.block.front-1);
    assert.equal(house.near(player).d.role,'lift');
    house.use(player,'use');
    tick(60);
    place(p.core.liftU,p.block.front+1);
    for(let i=1;i<p.storeys;i++) house.use(player,1);
    house.use(player,'use');
    tick(1200);
    assert.equal(player.y,p.floors.at(-1).y);
  } finally { m.dispose(); }
});
