import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

register(new URL('./three-alias.mjs',import.meta.url));
const { pragueProfile,pragueCourses,pragueBays }=await import('../js/prague-fronts.js');
const { pragueNear,pragueFar }=await import('../js/prague-relief.js');
const { buildingPlan,classify,brandOf }=await import('../js/interiors.js');
const { buildingWallHex,facadeRows_ }=await import('../js/meshes.js');
const { BAY_PITCH,WIN_W,rowFor,edgeRoles }=await import('../js/typology.js');
const { shellPieces }=await import('../js/pieces.js');
const { BuildingModel }=await import('../js/destructible.js');
const { INTERIOR }=await import('../js/config.js');
const { Scene }=await import('three');
const { linRGB }=await import('../js/roofs.js');
const { wallTone }=await import('../js/roofdata.js');
const { stampDistricts,CITY }=await import('../js/czech-districts.js');
const { stampPartyWalls }=await import('../js/partywalls.js');
const { decodeMap }=await import('../js/mapcodec.js');

const x=-92320,z=-7620;
const building=(typ,seed=7126269,L=21.6)=>({
  o:[[x,z],[x+L,z],[x+L,z+12],[x,z+12]],_id:3412,_cz:(seed<<4)|CITY,
  _typ:typ,_nova:typ==='nova',r:'flat',h:13.3,lv:4,_pw:[0,14,0,14],
  t:({office:'office',hall:'industrial',retail:'supermarket',pavilion:'restaurant',
    civic:'school',shop:'retail'})[typ] ?? 'apartments',
});
const profile=f=>pragueProfile(f,f._typ,'cz');
const types=['nova','functional','office','block','civic','shop','hall','retail','pavilion'];
const seeds=[7126269,17992201,8792375,28438626,6058142];

test('footprint seed, mapped finishes, real office layouts and protected buildings',()=>{
  assert.equal(WIN_W,BAY_PITCH);
  const styles=new Set();
  for(const seed of seeds) {
    const f=building('office',seed);
    const p=profile(f);
    assert.deepEqual(profile({...f,_id:18,o:[...f.o].reverse()}),p);
    assert.equal(p.family,facadeRows_(f,'office').family);
    styles.add(p.family);
    assert.equal(buildingWallHex({...f,c:'#8e7554'}),0x8e7554);
    assert.equal(profile({...f,c:'#8e7554'}).wall,0x8e7554);
  }
  assert.deepEqual(styles,new Set(['officeGrid','officeBands']));
  const f=building('functional');
  assert.equal(profile({...f,bm:4}).family,'officeGrid');
  assert.equal(profile({...f,bm:2}).family,'brick');
  assert.notEqual(profile({...f,bm:5}).ink,profile({...f,bm:7}).ink);
  for(const attrs of [{_brand:{}},{sealed:1},{_cz:0},{y:4},{_liege:{}},{o:[[0,0]]}])
    assert.equal(profile({...f,...attrs}),null);
  assert.equal(profile(building('house')).kind,'garden');
  assert.equal(profile(building('panel')).kind,'slab');
});

function elevation(rows,L,h,levels,fi,role,doors) {
  const courses=[],details=[],n=Math.round(L/WIN_W);
  pragueCourses(rows.prague,L,h,levels,fi,role,doors,(...a)=>courses.push(a));
  const row=rowFor(rows,fi,levels,role);
  pragueBays(rows.prague,L,h,levels,fi,role,row,rows,doors,n,(...a)=>details.push(a));
  return {courses,details,row,n};
}

test('opaque trim clears all panes, multiple doors and sloped entrances at both detail levels',()=>{
  const doors=[{t:.22,w:1.55},{t:.67,w:1.85}];
  for(const typ of types)for(const seed of seeds) {
    const f=building(typ,seed), rows=facadeRows_(f,classify(f));
    for(const L of [3.8,5.1,14.4,22,55,89.9,110])for(const h of [2.35,3.2,6.9]) {
      for(const fi of [0,1,3])for(const role of [0,1,5]) {
        if(role===1 && !rows.store)continue;
        const {courses,details,row,n}=elevation(rows,L,h,4,fi,role,doors);
        const boxes=courses.concat(details);
        const cost=courses.reduce((total,c)=>total+Math.ceil(c[2]/5.5),details.length);
        assert.ok(cost<=36,JSON.stringify({typ,seed,L,h,role,fi,cost}));
        if(role===5)assert.equal(boxes.length,0);
        for(const [u,y,w,H,d,c] of boxes) {
          assert.ok([u,y,w,H,d,c].every(Number.isFinite));
          assert.ok(w>0 && H>0 && d>0 && d<=.45);
          assert.ok(u-w/2>=-1e-6 && u+w/2<=L+1e-6 && y>=H/2 && y+H/2<=h+1e-6);
          if(!fi)for(const door of doors)
            assert.ok(Math.abs(u-door.t*L)>=(w+door.w)/2);
          if(!row.band || y-H/2>=row.band[1]*h || y+H/2<=row.band[0]*h)continue;
          const pw=L/n;
          for(let i=0;i<n;i++)assert.ok(Math.abs(u-(i+.5)*pw)>=(w+pw*row.frac)/2-1e-6,
            JSON.stringify({typ,seed,L,h,role,fi,u,y,w,H}));
        }
      }
    }
  }
});

test('a tall shed has continuous coping and a drip edge above the actual entrance',()=>{
  const f=building('hall',28438626,28), rows=facadeRows_(f,'industrial');
  const L=28, h=6.9, door={t:.5,w:2};
  const {courses,details}=elevation(rows,L,h,1,0,0,[door]);
  assert.ok(courses.some(([,y,w])=>y>h-.25 && w>L-.1));
  assert.ok(details.some(([u,,w,,d])=>u===14 && w>door.w && d>.4));
  for(const [u,y,w,H] of courses.concat(details)) {
    if(Math.abs(u-14)<(w+door.w)/2)assert.ok(y-H/2>INTERIOR.groundLift+INTERIOR.entryH);
  }
});

test('supermarket portal fits the solid door bays and skips adjacent glass and mall glazing',()=>{
  const L=14.904, h=7.4, f=building('retail',6058142,L);
  const run=(use,t)=>elevation(facadeRows_(f,use),L,h,1,0,1,[{t,w:2}]);
  const {courses,details,n}=run('supermarket',.5);
  assert.ok(courses.some(([,y,w,,d])=>y>h-.25 && w>L-.1 && d<.18));
  const frame=details.filter(([x])=>Math.abs(x-L/2)<L/n);
  assert.equal(frame.length,5);
  for(const [x,y,w,H] of frame) {
    assert.ok(Math.abs(x-L/2)+w/2<L/n);
    assert.ok(Math.abs(x-L/2)-w/2>1 || y-H/2>INTERIOR.groundLift+INTERIOR.entryH);
  }
  for(const skipped of [run('mall',.5),run('supermarket',.41)])
    assert.ok(skipped.details.every(([,,,,d])=>d<.3));
});

test('storefront trim stays behind the sign, even above a narrower doorway',()=>{
  for(const typ of ['office','nova','retail','pavilion']) {
    const f={...building(typ),u:'cafe'};
    const rows=facadeRows_(f,typ==='office'?'office':classify(f));
    assert.ok(rows.store);
    const h=3.2;
    for(const fi of [0,1]) {
      const {courses,details}=elevation(rows,24.5,h,typ==='pavilion'?1:4,fi,1,[{t:.5,w:2}]);
      for(const [,y,,height,depth] of courses.concat(details)) {
        const centre=fi*h+y;
        if(centre+height/2>h*.8+.11 && centre-height/2<h+.43)assert.ok(depth<.18);
      }
    }
  }
});

test('shared courses match split shell attachments including tint, position and height',()=>{
  const L=21.6, storeys=4,sH=3.2,y0=199;
  for(const typ of types)for(const seed of seeds.slice(0,2)) {
    const f=building(typ,seed,L),rows=facadeRows_(f,classify(f));
    const ent={i:0,t:.5,w:1.6},roles=edgeRoles(f.o,rows,0);
    const tris=[];
    pragueFar({triFacing:(...t)=>tris.push(t)},f,{rows,roles,ent,y0,storeys,sH});
    assert.ok(tris.length>0 && tris.length<=104);
    const boxes=[];
    for(let fi=0;fi<storeys;fi++) {
      const anchors=Array.from({length:8},()=>({}));
      pragueNear({rows,ring:f.o,storeys,sH,y0,entrance:ent},0,roles[0],fi,true,8,anchors,1);
      const layer=anchors.flatMap(a=>a.dress??[]);
      assert.ok(layer.length<=36 && layer.every(b=>b.kind==='ext' && b.pin && !b.lit && !b.uv));
      boxes.push(...layer);
    }
    let matched=0;
    for(let k=0;k<tris.length;k+=2) {
      const [x0,lo,Z,x1,,,,hi]=tris[k], rgb=tris[k].slice(12);
      if(Z>z)continue;
      const group=boxes.filter(o=>Math.abs(o.y-(lo+hi)/2)<1e-6 &&
        Math.abs(o.hy-(hi-lo)/2)<1e-6 && Math.abs(2*o.hz-(z-Z))<1e-6 &&
        o.x>=x0 && o.x<=x1 && linRGB(o.col).every((v,i)=>Math.abs(v-rgb[i])<1e-6));
      assert.ok(Math.abs(group.reduce((sum,o)=>sum+2*o.hx+.005,0)-(x1-x0))<1e-5,typ);
      matched++;
    }
    assert.ok(matched>0);
  }
});

test('no change to collision pieces, damage indices, French rails or individual night lights',()=>{
  for(const typ of ['office','nova','functional','hall','retail','pavilion']) {
    const f=building(typ);
    const plan=buildingPlan(f,[{p:[[x-5,z-5],[x+30,z-5]],d:1}],[f],200);
    plan.wallHex=buildingWallHex(f);
    assert.deepEqual(plan.rows.prague,facadeRows_(f,classify(f)).prague);
    const pieces=shellPieces(plan);
    const plain=shellPieces({...plan,_rows:null,rows:{...plan.rows,prague:null}});
    const geometry=arr=>arr.map(p=>[p.x,p.y,p.z,p.hx,p.hy,p.hz,p.yaw,p.kind,p.french,p.lit]);
    assert.deepEqual(geometry(pieces),geometry(plain));
    let added=0;
    pieces.forEach((p,i)=>{
      for(const d of (p.dress??[]).slice(plain[i].dress?.length??0)) {
        assert.ok(p.kind==='ext' && d.kind==='ext' && d.pin && !d.lit);
        assert.ok(d.z<z || d.z>z+12);
        added++;
      }
    });
    assert.ok(added>0,typ);
    if(typ==='nova')assert.ok(pieces.some(p=>p.french));
    if(typ==='office')assert.ok(pieces.some(p=>p.kind==='glass' && !p.lit));
  }
});

test('a destroyed exterior panel takes its fittings with it and leaves the panes alone',()=>{
  for(const typ of ['office','nova','hall']) {
    const f=building(typ),plan=buildingPlan(f,[],[f],200);
    plan.wallHex=buildingWallHex(f);
    plan.cells={atlas:null,pin:[.0625,.9375]};
    const model=new BuildingModel(new Scene(),f,plan,{}, {shellOnly:true});
    try {
      model.addShell();
      const index=model.pieces.findIndex(p=>p.kind==='ext' && p.dress?.some(d=>d.pin));
      assert.ok(index>=0);
      const host=model.pieces[index], shell=model._shell, glass=model._glass?.count;
      const count=shell.count;
      model._destroy(index,0,0,0,1,0,false,false);
      model._dirty=true;
      model.sync();
      assert.equal(model._shell,shell);
      assert.equal(shell.count,count-1-host.dress.length);
      assert.equal(model._glass?.count,glass);
      assert.equal(model.pieces.filter(p=>p.dead).length,1);
    } finally { model.dispose(); }
  }
});

test('ordinary Prague tiles contain both office layouts, flats and industrial buildings with stable profiles',()=>{
  const families=new Set();
  for(const key of ['-20_-2','-19_-2']) {
    const data=decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/'+key+'.atc',import.meta.url))));
    const bs=data.buildings;
    bs.forEach((f,i)=>f._id=i+1);
    stampPartyWalls(bs);
    for(const _ of stampDistricts(bs,data.roads)){}
    for(const f of bs) {
      const rows=facadeRows_(f,classify(f)), p=rows.prague;
      if(!['modern','works'].includes(p?.kind) || brandOf(f))continue;
      families.add(p.family);
      assert.deepEqual(p,pragueProfile({...f,_id:913},rows.typ,'cz'));
      if(f.bm && !f.c && wallTone(f,.5)!=null)assert.equal(p.wall,buildingWallHex(f));
    }
  }
  for(const name of ['officeGrid','officeBands','nova','functional','hall','retail','pavilion'])
    assert.ok(families.has(name),name);
});
