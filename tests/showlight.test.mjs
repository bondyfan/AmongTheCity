import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { makeSite } from '../js/stores/site.js';
import { storeChain } from '../js/stores/chains.js';
import { storeKey } from '../js/stores/showtags.js';
import { showLayout } from '../js/stores/showlayout.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { dealerFocus,dealerUniforms,trackDisplays } = await import('../js/stores/showlight.js');
const { FITTINGS } = await import('../js/stores/fixgeo.js');
const { buildShellFx,ceilAt } = await import('../js/stores/shellfx.js');
const { showBoards } = await import('../js/stores/showboards.js');

// The building Frank saw in the film. The gate faces away from the world axes.
const tile=decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/-1_0.atc',import.meta.url))));
const f=tile.buildings.find(o=>storeKey(o)===4132346189);
const site=makeSite(f,storeChain(f),0),layout=showLayout(site);

test('the Pardubice gallery leaves the gate clear and matches spec stands to offers',()=>{
  assert.equal(layout.stands[0].kind,'bmw');
  const cards=layout.fixtures.filter(o=>o.t==='stand');
  assert.equal(cards.length,layout.stands.length);
  for (const point of layout.points) {
    const card=cards.find(o=>o.slot===point.slot);
    assert.ok(card && Math.abs(point.a+.55-card.a)<1e-6);
    assert.equal(card.b,point.b);
  }
  assert.ok(layout.fixtures.some(o=>o.t==='lounge'));
  for (const o of layout.fixtures.filter(o=>o.t==='lounge'||o.t==='planter')) {
    assert.ok(o.a>layout.stands[0].a+3.5);
    const geo=FITTINGS[o.t]().build();
    geo.computeBoundingBox();
    const {min,max}=geo.boundingBox;
    assert.ok(o.b+min.x>0 && o.b+max.x<layout.room.W);
    assert.ok(o.a-min.z<layout.room.D);
    assert.ok(max.y+site.floor+.03<ceilAt(site,0));
    geo.dispose();
  }
});

test('printed cards sit on the sloped holders only, with no price mat or overhead board',()=>{
  const text=[];
  const old=globalThis.document;
  try {
    globalThis.document={createElement:()=>({getContext:()=>({
      fillText:s=>text.push(s), fillRect(){}, save(){}, restore(){}, translate(){}, scale(){}
    })})};
    let mesh;
    const cards=showBoards(site,layout,{add:m=>{mesh=m;}});
    const p=mesh.geometry.attributes.position;
    assert.equal(p.count,6*(layout.points.length+1));
    for (let i=0;i<layout.points.length*6;i++) {
      const card=layout.fixtures.filter(o=>o.t==='stand')[Math.floor(i/6)];
      assert.ok(Math.abs(p.getX(i)-layout.room.r.u0-card.b)<.22);
      assert.ok(Math.abs(p.getZ(i)-layout.room.r.v1+card.a)<.10);
      assert.ok(p.getY(i)>site.floor+.97 && p.getY(i)<site.floor+1.26);
    }
    assert.ok(text.includes(layout.stands[0].name));
    cards.dispose();
  } finally { if(old)globalThis.document=old;else delete globalThis.document; }
});

test('dealer reflection uses the gate and wheel deck and switches off when leaving',()=>{
  const fx=buildShellFx(site,216);
  const rec={site,doorX:site.door.x,doorZ:site.door.z,base:216,dist:0,full:{layout},fx};
  dealerFocus(rec,ceilAt(site,0)-.01);
  const gate=dealerUniforms.dealerGate.value,axes=dealerUniforms.dealerAxes.value;
  assert.equal(gate.y,216+(site.floor+.03));
  assert.equal(gate.w,1);
  const c=layout.stands[0],x=c.x-gate.x,z=c.z-gate.z;
  assert.ok(Math.abs(x*axes.x+z*axes.y)<.001);
  assert.ok(x*axes.z+z*axes.w<-7);
  assert.equal(fx.mats.floorMat.map,null);
  assert.notEqual(fx.mats.floorMat.customProgramCacheKey(),fx.mats.ceilMat.customProgramCacheKey());
  const car={...c};
  trackDisplays(rec,[{car}]);
  const wheel=fx.mats.floorMat.userData.contacts[0];
  assert.ok(Math.abs(wheel.x)<.001 && wheel.y<-7 && wheel.w>.999);
  car.x+=site.ux;
  car.z+=site.uz;
  trackDisplays(rec,[{car}]);
  assert.ok(Math.abs(wheel.x-1)<.001);
  trackDisplays(rec,[]);
  assert.ok(wheel.x>1000);
  dealerFocus(null);
  assert.equal(gate.w,0);
  fx.dispose();
});
