import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const THREE = await import('three');
const { pointInPolygon } = await import('../js/geo.js');
const { roofInto } = await import('../js/roofs.js');
const { stampPartyWalls } = await import('../js/partywalls.js');
const { roofPin, rnd } = await import('../js/typologycells.js');
const { pragueClay } = await import('../js/prague-roof.js');
const { paintPantiles } = await import('../js/roof-clay.js');
const { buildFacadeMaterial } = await import('../js/facadeatlas.js');
const { roofFinish } = await import('../js/world-ultra/roof.js');

const v = ring => ring.map(([x,z]) => new THREE.Vector2(x,z));
const tri = (o,i) => THREE.ShapeUtils.triangulateShape(v(o), i.map(v));
const wall = [.6,.5,.4];
const sample = {shape:'gable',style:'slate',src:'proc',old:true,hex:0x884a39,ov:.32};
const house = {o:[[-95612.7,-6163.9],[-95606.2,-6155.2],[-95601.9,-6150.6],
  [-95588.3,-6137.5],[-95593.7,-6131.2],[-95597.8,-6134.2],[-95600.3,-6136],
  [-95601.7,-6136.9],[-95616.7,-6151.3],[-95622,-6158]],_id:91230582,h:16.7};
const tile = String(roofPin('pantile')), barrel = String(roofPin('barrel'));
function record(f,roof,opts,typ='tenement') {
  const faces = [];
  let pin;
  const sink = {
    pinTo(u,v) { pin = String([u,v]); },
    triFacing(...p) {
      assert.equal(p.length,15);
      assert.ok(p.every(Number.isFinite));
      faces.push({pin,p});
    }
  };
  assert.ok(roofInto(sink,f,typ,roof,20,wall,4,{...opts,tri}));
  return faces;
}

test('Prague fired clay preserves explicit slate, flat decks and out-of-town houses', () => {
  assert.ok(pragueClay(house,sample));
  assert.ok(pragueClay({o:[[-96230.7,-6007.3]]},{...sample,style:'tile',old:false}));
  for (const change of [{src:'tag'},{style:'metal'},{shape:'flat'},{hex:0x555962}])
    assert.equal(pragueClay(house,{...sample,...change}),false);
  assert.equal(pragueClay({o:[[0,0]]},sample),false);
});

test('riverfront roof lights follow the shallow tiled planes and stay off attic roofs', () => {
  const river={_id:90180665,h:14,o:[[-96230.7,-6007.3],[-96222,-6007.7],[-96220.3,-5971.2],
    [-96229.2,-5970.8],[-96229.4,-5975.2],[-96240.7,-5974.8],[-96242.1,-6006.7]]};
  const roof={...sample,style:'tile',old:false};
  const windows=(r,opts)=>record(river,r,opts).filter(({p})=>p[14]===.132);
  const panes=windows(roof,{soffit:true});
  assert.equal(panes.length,20);
  assert.ok(panes.every(({p})=>Math.max(p[1],p[4],p[7])-Math.min(p[1],p[4],p[7])>.55));
  assert.equal(windows({...roof,attic:1},{soffit:true}).length,0);
  assert.equal(windows(roof,{}).length,0);
});

test('Lazar roof retains both slope planes in every tier and adds a bounded near silhouette', () => {
  const near=record(house,sample,{soffit:true});
  const slopes = faces => faces.filter(t=>t.pin===tile && t.p[10]>0);
  assert.equal(slopes(near).length,4);
  for (const opts of [{bare:true},{}]) {
    const far=record(house,sample,opts);
    assert.deepEqual(slopes(near),slopes(far));
    assert.ok(!far.some(t=>t.pin===barrel));
  }
  assert.equal(near.filter(t=>t.pin===barrel).length,12);
  assert.ok(near.length<760);
  const aprons=near.filter(({p})=>p[12]===.121);
  assert.ok(aprons.length>=16);
  for (const {p} of aprons)
    assert.ok(Math.max(p[1],p[4],p[7])-Math.min(p[1],p[4],p[7])>.1);
  assert.deepEqual(record(house,sample,{soffit:true}),near);
});

const buildings=JSON.parse(readFileSync(new URL('../public/data/tiles/-20_-2.json',import.meta.url))).buildings
  .filter(b=>Math.hypot(b.o[0][0]+95600,b.o[0][1]+6200)<200);
stampPartyWalls(buildings);

test('narrow gable at U Kamenného beránka keeps its pitch despite the party walls', () => {
  const f=buildings.find(b=>b.n==='U Kamenného beránka');
  f._id=91230584;
  const roof={...sample,shape:'cap',style:'tile'};
  for (const opts of [{bare:true},{},{soffit:true}]) {
    const faces=record(f,roof,opts).filter(t=>t.pin===tile);
    assert.ok(faces.some(({p})=>Math.max(p[1],p[4],p[7])>23));
    assert.ok(faces.every(({p})=>Math.max(p[1],p[4],p[7])<=26));
  }
});

test('Kinsky Palace retains two open yards and a 7 m street roof across tiers', () => {
  const f=buildings.find(b=>b.n==='palác Kinských');
  assert.equal(f.i.length,2);
  f._id=91238769;
  const roof={...sample,shape:'cap',style:'tile',src:'tag',rise:f.rh};
  for (const opts of [{bare:true},{},{soffit:true}]) {
    const faces=record(f,roof,opts,'civic').filter(t=>t.pin===tile);
    const highest=Math.max(...faces.flatMap(({p})=>[p[1],p[4],p[7]]));
    assert.equal(highest,27);
    for (const {p} of faces) {
      if (Math.max(p[1],p[4],p[7])<22) continue;
      for (let a=0; a<=10; ++a) for (let b=0; b<=10-a; ++b) {
        const at=i=>(a*p[i]+b*p[i+3]+(10-a-b)*p[i+6])/10;
        assert.ok(!f.i.some(h=>pointInPolygon(at(0),at(2),h)),'slope over courtyard '+[at(0),at(2)]);
      }
    }
  }
});

test('fired clay cell has tonal range, no transparent gutters and repeatable firing', () => {
  function swatch() {
    let data;
    paintPantiles({createImageData:()=>({data:new Uint8ClampedArray(240*240*4)}),
      putImageData:img=>{data=img.data;}},240,i=>rnd(52,i));
    return data;
  }
  const bytes=swatch();
  assert.deepEqual(bytes,swatch());
  assert.ok(bytes.every((v,i)=>i%4!==3 || v===255));
  const row=bytes.filter((v,i)=>i<240*4 && i%4===0);
  assert.ok(Math.max(...row)-Math.min(...row)>80);
});

test('common material and Ultra share one clay lookup, slope lighting and weather', () => {
  const original=globalThis.document;
  globalThis.document={createElement:()=>({getContext:()=>null})};
  let mat;
  try { mat=buildFacadeMaterial(); }
  finally { if (original) globalThis.document=original; else delete globalThis.document; }
  const roof={material:mat,geometry:{attributes:{uv:true}}};
  const restore=roofFinish(roof,new Map(),null,new THREE.Vector3());
  for (const material of [mat,roof.material]) {
    const sh={...THREE.ShaderLib.lambert,uniforms:{}};
    material.onBeforeCompile(sh);
    assert.equal(sh.fragmentShader.match(/textureGrad\(uRoof,/g).length,1);
    assert.match(sh.fragmentShader,/mat3\(viewMatrix\) \* claySlope/);
    assert.ok(sh.uniforms.uWeather && sh.uniforms.uNight);
    if (material!==mat) assert.ok(sh.uniforms.uRoofGrain);
  }
  restore();
  assert.equal(roof.material,mat);
});
