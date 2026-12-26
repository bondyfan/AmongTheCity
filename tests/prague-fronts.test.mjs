import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';

register(new URL('./three-alias.mjs', import.meta.url));
const {buildBuildingsMesh, facadeRows_, buildingWallHex} = await import('../js/meshes.js');
const {buildingPlan, classify} = await import('../js/interiors.js');
const {shellPieces} = await import('../js/pieces.js');
const {chunkKey} = await import('../js/geo.js');
const {stampPartyWalls} = await import('../js/partywalls.js');
const {stampDistricts, OLD, CITY, ESTATE, VILLAGE, SUBURB, WORKS} = await import('../js/czech-districts.js');
const {pragueProfile} = await import('../js/prague-fronts.js');
const {pragueFar} = await import('../js/prague-relief.js');
const {edgeRoles} = await import('../js/typology.js');
const {vergeUV} = await import('../js/vergefinish.js');
const {decodeMap} = await import('../js/mapcodec.js');
const {sealedGrid} = await import('../js/sealed.js');
const {computeVerge} = await import('../js/streets.js');

const ring=(x,z,w=16,h=10)=>[[x,z],[x+w,z],[x+w,z+h],[x,z+h]];
const feature=(x=-94860,z=-5010)=>({
  o:ring(x,z), t:'apartments',r:'hipped',lv:4,h:14,_cz:(483<<4)|OLD,_id:483,
  _pw:[0,14,0,14], _home:chunkKey(x,z)
});
const street=(x,z)=>({t:'residential',p:[[x,z],[x+54,z]],_len:54,w:6,d:1,s:'asphalt'});
const road=street(-94861,-5017);

test('local character follows the map, never tile order or window level of detail',()=>{
  const b=feature(-95620,-6210);
  const a=pragueProfile(b,'tenement','cz');
  assert.equal(a.kind,'core');
  assert.deepEqual(pragueProfile({...b,_id:13781,o:[...b.o].reverse()},'tenement','cz'),a);
  const kinds=[[OLD,'tenement'],[CITY,'functional'],[ESTATE,'panel'],[VILLAGE,'house'],
    [SUBURB,'house'],[WORKS,'hall']].map(([z,t])=>pragueProfile({...feature(),_cz:256+z},t,'cz').kind);
  assert.equal(new Set([...kinds,a.kind]).size,7);
  for(const f of [feature(1500,-500), {...b,y:5}, {...b,sealed:1}, {...b,_cz:0}])
    assert.ok(!pragueProfile(f,'tenement','cz'));
  assert.ok(!pragueProfile(b,'tenement','mahe'));
  assert.ok(!pragueProfile(b,'church','cz'));
  assert.equal(buildingWallHex({...b,c:'#946479'}),0x946479);
});

test('ordinary street and shell use one profile, new fittings stay out of collisions and party walls',()=>{
  const f=feature(), rows=facadeRows_(f,classify(f));
  const plan=buildingPlan(f,[road],[f],210);
  assert.ok(rows.prague);
  assert.deepEqual(plan.rows.prague,rows.prague);
  plan.wallHex=buildingWallHex(f);
  const pieces=shellPieces(plan);
  const plain=shellPieces({...plan,_rows:null,rows:{...plan.rows,prague:null}});
  const solids=arr=>arr.map(({x,y,z,hx,hy,hz,kind})=>[x,y,z,hx,hy,hz,kind]);
  assert.deepEqual(solids(pieces),solids(plain));
  const extra=pieces.flatMap((p,i)=>(p.dress??[]).slice((plain[i].dress??[]).length));
  assert.ok(extra.length>12&&extra.length<=240,extra.length);
  const door=plan.entrance;
  for(const d of extra){
    assert.ok([d.x,d.y,d.z,d.hx,d.hy,d.hz,d.col,d.yaw].every(Number.isFinite));
    assert.ok(d.hx>0&&d.hy>0&&d.hz>0);
    assert.ok(d.z<=f.o[0][1]||d.z>=f.o[2][1],'shared side');
    if(d.y-d.hy<plan.y0+2.35&&Math.abs(d.z-door.z)<.5)
      assert.ok(Math.abs(d.x-door.x)>=door.w/2+d.hx-.008,'no panel covering doorway');
  }
});

test('a water tower above attached houses keeps a bare shared wall and exposed upper openings',()=>{
  const f={...feature(),n:'Staroměstská vodárenská věž',lv:11,h:36,_pw:[10.5,10.5,39,10.5]};
  const rows=facadeRows_(f,classify(f));
  assert.equal(rows.prague.kind,'tower');
  assert.equal(rows.balc,null);
  assert.equal(rows.mid.solid,true);
  const tris=[];
  pragueFar({triFacing:(...t)=>tris.push(t)},f,{rows,roles:edgeRoles(f.o,rows),y0:210,storeys:11,sH:3.2});
  assert.ok(tris.length>0);
  for(const t of tris){
    for(let i=0;i<9;i+=3)assert.ok(t[i+1]>220.5);
    assert.ok(t.every(Number.isFinite));
  }
});

test('the Prague mosaic follows the kerb and wraps between complete diamonds',()=>{
  const a=new Float32Array(12), b=new Float32Array(12);
  vergeUV(a,63,64,.5,.75,false,false,true);
  vergeUV(b,64,66,.5,.75,false,false,true);
  assert.ok(a.every(t=>t>=0&&t<=1) && b.every(t=>t>=0&&t<=1));
  assert.equal((a[2]-b[0])*256/1.28,50);
  assert.ok(a[0]>.61&&b[0]>.61);
});

test('merged frontage shares the existing draw and stays out of the distant mesh',()=>{
  // The Prague survey also selects the roof section. Hold it fixed so
  // this comparison isolates the frontage in both mesh tiers.
  const ref=feature(), roof=buildingPlan(ref,[road],[ref],210).roof;
  function sample(lite,ok) {
    const f=feature(), key=f._home;
    f._roof={...roof};
    // Keep the seed equal to the id in both tiers, including roof furniture.
    if(!ok) f._cz=0;
    const c={buildings:[f],roads:[road]};
    const g=buildBuildingsMesh({chunkIndex:new Map([[key,c]])},...key.split(',').map(Number),{
      terrain:{heightAt:()=>210,ready:()=>true},facades:true,brandMat:()=>({}),_facadeMat:{},shellLod:lite
    });
    let count=0;
    for(const node of g.children){
      const attrs=node.geometry.attributes;
      for(const a of Object.values(attrs))assert.ok(a.array.every(Number.isFinite));
      count+=attrs.position.count/3;
      node.geometry.dispose();
    }
    return [g.children.length,count];
  }
  const [calls,tris]=sample(false,true),[old,orig]=sample(false,false);
  assert.equal(calls,old);
  assert.ok(tris>orig&&tris-orig<=80,[tris,orig]);
  assert.deepEqual(sample(true,true),sample(true,false));
});

test('the Prague profile is present in ordinary ATC1 data beyond both landmark scenes',()=>{
  const types=new Set();
  for(const key of ['-20_-2','-19_-1','0_-1']){
    const data=decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/'+key+'.atc',import.meta.url))));
    const bs=data.buildings;
    bs.forEach((f,i)=>f._id=i+1);
    stampPartyWalls(bs);
    for(const _ of stampDistricts(bs,data.roads)){}
    let n=0;
    for(const f of bs) {
      const profile=facadeRows_(f,classify(f)).prague;
      if(profile){types.add(profile.kind);n++}
    }
    if(key==='0_-1')assert.equal(n,0);
    else assert.ok(n>1000);
  }
  assert.ok(types.size>=6);
});

test('a shared street gains a stone apron only by continuous Prague fronts, never on a lawn or bank',()=>{
  function sample(x,z,makeGreen=false,slope=0){
    const buildings=[feature(x+16,z+16)], s=street(x+6,z+9);
    s.t='living_street';s.s='cobble';
    const green=makeGreen?[{o:ring(x+12,z+12,24,4)}]:[];
    const cell={buildings,roads:[s],green};
    const mask=sealedGrid(cell,x/120,z/120,{heightAt:(a,b)=>a*slope});
    return mask?.[7*60+10]??0;
  }
  assert.equal(sample(-95520,-6240),1);
  assert.equal(sample(-95520,-6240,true),0);
  assert.equal(sample(-95520,-6240,false,.3),0);
  assert.equal(sample(1200,-600),0);
});

test('pavement closes a parallel footway gap in a tenement street but respects gardens',()=>{
  function verge(x,z,green,kind=OLD){
    const road=street(x+6,z+18);
    const buildings=[{...feature(x+10,z+26),_cz:256+kind}];
    const path={t:'footway',p:[[x+5,z+25],[x+61,z+25]],s:'paving',w:1.75};
    const cell={buildings,roads:[road,path],green:green?[{o:ring(x+8,z+21,40,4)}]:[]};
    const city={chunkIndex:new Map([[chunkKey(x,z),cell]])};
    const vg=computeVerge(city,road);
    return vg.t[0][6];
  }
  assert.equal(verge(-94920,-5040,false),1);
  assert.equal(verge(-94920,-5040,true),2);
  assert.equal(verge(-94920,-5040,false,VILLAGE),2);
  assert.equal(verge(1200,-600,false),2);
});
