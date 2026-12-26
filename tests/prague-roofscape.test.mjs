import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));

const THREE=await import('three');
const { clearRoof }=await import('../js/prague-deck.js');
const { simpleParties }=await import('../js/prague-mansard.js');
const { roofOf,shapeOf,roofFurniture,roofPin }=await import('../js/typology.js');
const { roofInto }=await import('../js/roofs.js');
const { roofGeometry }=await import('../js/meshes.js');
const { cutRoof }=await import('../js/breach.js');
const { pointInPolygon }=await import('../js/geo.js');

const X=-93500, Z=-5700;
const rect=(x,z,w,d)=>[[x,z],[x+w,z],[x+w,z+d],[x,z+d]];
const block=(extra={})=>({o:rect(X,Z,24,14),h:17,lv:5,_cz:359*16+1,
  _id:111,t:'apartments',r:'gabled',...extra});
const vectors=r=>r.map(([x,z])=>new THREE.Vector2(x,z));
const tri=(o,i)=>THREE.ShapeUtils.triangulateShape(vectors(o),i.map(vectors));
function record(f,typ,options={}) {
  const roof=roofOf(f,typ), faces=[];
  let uv;
  const sink={
    pinTo(u,v){uv=String([u,v]);},
    triFacing(...p){
      assert.equal(p.length,15);
      assert.ok(p.every(Number.isFinite));
      faces.push({uv,p});
    }
  };
  const built=roofInto(sink,f,typ,roof,20,[.76,.65,.57],5,{tri,...options});
  return {built,faces,roof};
}

test('Prague keeps measured shapes, dimensions, orientation and finishes ahead of procedural choices',()=>{
  const shapes={hipped:'hip','half-hipped':'halfhip',gabled:'gable',pyramidal:'pyramid',
    mansard:'cap',skillion:'mono',flat:'flat'};
  for (const [r,shape] of Object.entries(shapes)) for (let id=1; id<18; id++) {
    const f=block({r,_id:id,_cz:16*id+6,rm:8,rc:'#52575c',rh:3.85,ro:2});
    const roof=roofOf(f,'tenement');
    assert.equal(roof.shape,shape);
    assert.equal(roof.style,'slate');
    assert.equal(roof.src,'tag');
    if (r!=='flat') assert.equal(roof.rise,3.85);
    if (r==='gabled') assert.equal(roof.swap,true);
  }
  assert.equal(roofOf(block({r:null,rc:'#bb5434'}),'block').shape,'flat');
  assert.equal(roofOf(block({r:'gabled'}),'panel').shape,'gable');
  assert.equal(roofOf(block({r:'hipped',o:rect(X,Z,17,15)}),'tenement').shape,'hip');
  assert.equal(roofOf(block({o:rect(X,Z,38,25)}),'tenement').shape,'gable');
});

test('a measured mansard height wins over inferred attic height with and without a court',()=>{
  for (const i of [[],[rect(X+6,Z+4,10,5)]]) {
    const f=block({i,r:'mansard',rh:3.1,rl:2});
    const {faces,built}=record(f,'tenement',{bare:true});
    assert.ok(built);
    assert.equal(Math.max(...faces.flatMap(({p})=>[p[1],p[4],p[7]])),23.1);
  }
});

test('street-facing ridge follows a row only when both sides agree and no direction was surveyed',()=>{
  const parcel={o:rect(X,Z,18,11),_pw:[15,0,18,0]};
  assert.ok(roofOf(block(parcel),'tenement').swap);
  for (const override of [{rd:0},{ro:1},{_pw:[15,0,0,0]}])
    assert.ok(!roofOf(block({...parcel,...override}),'tenement').swap);
  const f=block(parcel), g=block({...parcel,_id:78422});
  assert.deepEqual(roofOf(f,'tenement'),roofOf(g,'tenement'));
  assert.deepEqual(roofFurniture(f,'tenement',f._roof,5),roofFurniture(g,'tenement',g._roof,5));
});

test('dormers stay on free slopes and clear of flues, tagged attic windows and low roofs',()=>{
  let count=0;
  const panes=f=>record(f,'tenement').faces.filter(({p})=>p[12]===.042 && p[13]===.077);
  for (let seed=1; seed<=15; seed++) {
    const f=block({_cz:16*seed+1,_pw:[15,0,0,0],rh:5});
    const windows=panes(f);
    count+=windows.length;
    for (const {p} of windows) {
      assert.ok(p[2]>Z+7);
      assert.ok(p[1]>20 && p[1]<25);
    }
    assert.equal(panes(block({_cz:16*seed+1,rl:1})).length,0);
    assert.equal(panes(block({_cz:16*seed+1,rl:0})).length,0);
  }
  assert.ok(count>24);
});

test('corners and centres alone cannot detect slots or a light well entirely under a unit',()=>{
  const f=block({i:[rect(X+11,Z+8,.7,1)]});
  assert.ok(!clearRoof(f,X+12,Z+7,1,0,4,3));
  assert.ok(clearRoof(f,X+4,Z+7,1,0,2,2));
  const notch=block({o:[[0,0],[24,0],[24,14],[11,14],[11,4],[10,4],[10,14],[0,14]]});
  assert.ok(!clearRoof(notch,12,7,1,0,4,2));
  const q=Math.SQRT1_2;
  assert.ok(!clearRoof(notch,12,7,q,q,4,2));
});

test('simplified roof edges retain their party walls and reject a partial join',()=>{
  const o=rect(X,Z,20,10);
  const ring=[o[0],[X+8,Z+.04],...o.slice(1)];
  assert.deepEqual(simpleParties({o:ring,_pw:[12,16,0,0,0]},o),[0,1,1,1]);
  assert.equal(simpleParties({o:ring,_pw:[0,16,0,0,0]},o),false);
  assert.equal(simpleParties({o:ring,_pw:[0,0,0,0,0]},[o[0],[X+21,Z],...o.slice(2)]),false);
});

test('a ventilation duct stops before a slit in the deck, even when both machines fit',()=>{
  const machines=i=>{
    const f=block({r:'flat',o:rect(X,Z,34,21),i});
    return roofFurniture(f,'hall',roofOf(f,'hall'),1).filter(it=>it.unit==='cooler');
  };
  const intact=machines([]);
  assert.equal(intact.length,2);
  assert.ok(intact[0].duct>8);
  const slit=machines([rect(X+16.8,Z+1,.4,19)]);
  assert.equal(slit.length,2);
  assert.ok(!slit[0].duct);
});

test('U-shaped mansard crown leaves its notch open, with or without a separate inner courtyard',()=>{
  const o=[[0,0],[33,0],[33,32],[22,32],[22,12],[11,12],[11,32],[0,32]]
    .map(([x,z])=>[X+x,Z+z]);
  for (const i of [[],[rect(X+4,Z+14,3,7)]]) {
    const f=block({o,i,r:'mansard',rh:3.8});
    const {faces,built}=record(f,'tenement',{bare:true});
    assert.ok(built);
    for (const {p} of faces) {
      for (let a=1; a<8; a++) for (let b=1; b<8-a; b++) {
        const at=k=>(a*p[k]+b*p[k+3]+(8-a-b)*p[k+6])/8;
        const x=at(0),z=at(2);
        assert.ok(!(x>X+11.45 && x<X+21.55 && z>Z+12.45));
        if (i.length) assert.ok(!pointInPolygon(x,z,rect(X+4.4,Z+14.4,2.2,6.2)));
      }
    }
  }
});

test('lift rooms, air handlers and roof lanterns use the same positions and clearances across tiers',()=>{
  const kinds=new Set();
  for (const typ of ['office','panel','hall','nova','functional','civic','retail']) {
    const f=block({r:undefined,o:rect(X,Z,56,28),i:[rect(X+17,Z+8,18,12)]});
    const mid=record(f,typ),near=record(f,typ,{soffit:true});
    assert.ok(!mid.built && !near.built);
    const plan=roofFurniture(f,typ,mid.roof,5);
    assert.ok(plan.length>0 && plan.length<=8);
    const S=shapeOf(f);
    for (const it of plan) {
      kinds.add(it.unit);
      const u=S.cu+it.u, v=S.cv+it.v;
      assert.ok(clearRoof(f,u*S.ux+v*S.vx,u*S.uz+v*S.vz,S.ux,S.uz,it.w/2+.63,it.d/2+.63));
      for (const p of plan) if (p!==it)
        assert.ok(Math.abs(it.u-p.u)>(it.w+p.w)/2+.6 || Math.abs(it.v-p.v)>(it.d+p.d)/2+.6);
    }
    const detail=new Set(near.faces.map(t=>JSON.stringify(t)));
    assert.ok(mid.faces.every(t=>detail.has(JSON.stringify(t))));
    assert.ok(mid.faces.length<=200 && near.faces.length<390);
  }
  assert.deepEqual(kinds,new Set(['lift','cooler','vent','lantern']));
});

test('slopes and roof tint stay identical at all distances, down to the actual destructible roof',()=>{
  const f=block({r:'gabled',rh:4.7});
  const capture=opts=>record(f,'tenement',opts).faces.filter(t=>t.uv===String(roofPin(f._roof.style)) && t.p[10]>0);
  const bare=capture({bare:true});
  assert.equal(bare.length,4);
  assert.deepEqual(capture({}),bare);
  assert.deepEqual(capture({soffit:true}),bare);
  const stack=roofFurniture(f,'tenement',f._roof,5)[0];
  const S=shapeOf(f),u=S.cu+stack.u,v=S.cv+stack.v;
  const x=u*S.ux+v*S.vx,z=u*S.uz+v*S.vz;
  const mesh=new THREE.Mesh(roofGeometry(f,20,0xbfb9ac));
  const localVertices=()=>{
    const pos=mesh.geometry.attributes.position;
    let n=0;
    for (let i=0; i<pos.count; i++) if (Math.hypot(pos.getX(i)-x,pos.getZ(i)-z)<.84) n++;
    return n;
  };
  assert.ok(localVertices()>18);
  cutRoof(mesh,x,z,2.1);
  assert.equal(localVertices(),0);
  assert.ok(mesh.userData.brokenLip.length && mesh.geometry.attributes.position.count>0);
  mesh.geometry.dispose(); mesh.material.dispose();
});

test('a local breach cuts through one cooler and leaves its neighbour in place',()=>{
  const f=block({r:'flat',_typ:'office',o:rect(X,Z,34,21)});
  const S=shapeOf(f), plan=roofFurniture(f,'office',roofOf(f,'office'),5);
  const units=plan.filter(it=>it.unit==='cooler').map(({u,v})=>[
    (S.cu+u)*S.ux+(S.cv+v)*S.vx, (S.cu+u)*S.uz+(S.cv+v)*S.vz
  ]);
  assert.equal(units.length,2);
  const mesh=new THREE.Mesh(roofGeometry(f,20,0xbfb9ac));
  // The cut retriangulates the duct that reaches both units. Compare
  // complete local faces so a duplicated duct endpoint is not a new fan.
  const localFaces=([x,z])=>{
    const pos=mesh.geometry.attributes.position;
    const faces=[];
    for (let i=0; i<pos.count; i+=3)
      if ([i,i+1,i+2].every(k=>Math.hypot(pos.getX(k)-x,pos.getZ(k)-z)<2.5))
        faces.push(...pos.array.subarray(i*3,i*3+9));
    return faces;
  };
  const before=units.map(localFaces);
  assert.ok(before.every(faces=>faces.length>=9*30));
  cutRoof(mesh,...units[0],3.2);
  assert.deepEqual(units.map(localFaces),[[],before[1]]);
  mesh.geometry.dispose(); mesh.material.dispose();
});

test('ordinary Prague detailing skips landmarks, lifted structures, other cities and planted or glazed decks',()=>{
  for (const extra of [{sealed:true},{_sq:1},{y:3},{o:rect(0,0,20,10)},{n:'palác Kinských'},{n:'Vodárenská věž'}]) {
    const f=block(extra);
    assert.ok(!roofOf(f,'tenement').praguePitch);
    assert.ok(!roofOf(block({...extra,r:'flat'}),'office').pragueDeck);
  }
  for (const rm of [5,6,15]) {
    const f=block({rm,r:'flat'});
    assert.deepEqual(roofFurniture(f,'office',roofOf(f,'office'),5),[]);
  }
});
