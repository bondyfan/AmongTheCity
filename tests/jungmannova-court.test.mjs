import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import { decodeMap } from '../js/mapcodec.js';
import { restoreSports } from '../js/sports/tags.js';
import { planArea, worldPoint } from '../js/sports/plan.js';
import { pointInPolygon, polygonArea } from '../js/geo.js';
import { stampPartyWalls } from '../js/partywalls.js';
import { courtGround, courtFences, courtPlanting } from '../js/pardubice-court.js';
import { roofOf, shapeOf, roofPin } from '../js/typology.js';
import { roofInto, ringSelfIntersects } from '../js/roofs.js';
import { GrassMask } from '../js/grassmask.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { ShapeUtils, Vector2 } = await import('three');
const tri = ring => ShapeUtils.triangulateShape(ring.map(p=>new Vector2(...p)),[]);
const file = name => readFileSync(new URL('../public/data/regions/cz/'+name,import.meta.url));
const tile = decodeMap(gunzipSync(file('tiles/0_-1.atc')));
restoreSports(tile,JSON.parse(file('sports.json')).tiles['0_-1']);
const garden = f => f.o.some(([x,z])=>x>535 && x<599 && z>-216 && z< -130);
const buildings = tile.buildings.filter(garden);
const green = courtGround(tile,tile.green.filter(garden),9000);
const beds = green.filter(g=>g._courtLawn);
const pitch = green.find(g=>g.game==='field_hockey');
const barrier = tile.barriers.find(f=>f.p[0][0]===546.2 && f.p[0][1]===-172.3);
const barriers = courtFences(tile,[barrier]);
const cell = {green,barriers,buildings,roads:[],water:[],rails:[],trees:[],paved:[]};
const chunkIndex = new Map([['4,-2',cell]]);

test('Jungmannova lawns reach the shadowed corner and stay off both play surfaces',()=>{
  assert.equal(beds.length,4);
  for (const f of beds) {
    assert.ok(!ringSelfIntersects(f.o));
    const area=tri(f.o).reduce((a,t)=>a+Math.abs(polygonArea(t.map(i=>f.o[i]))),0);
    assert.ok(Math.abs(area-Math.abs(polygonArea(f.o)))<.001);
  }
  const mask=new GrassMask({chunkIndex},{classAt:()=>1});
  mask._build('4,-2');
  for (const p of [[586,-138],[589,-145],[579,-155],[586,-192],[563,-161],[540,-161]])
    assert.equal(mask.heightAt(...p),17,p.join(','));
  for (const p of [[552,-161],[545,-187],[594,-154]])
    assert.equal(mask.heightAt(...p),0,p.join(','));
  const trees=[];
  courtPlanting(trees);
  for (const {x,z} of trees) {
    assert.ok(beds.some(b=>pointInPolygon(x,z,b.o)));
    assert.ok(!buildings.some(b=>pointInPolygon(x,z,b.o)));
  }
  assert.equal(courtGround({tx:1,tz:-1},green,0),green);
});

test('the wire gate faces the path and preserves the full usable court with two clear ends',()=>{
  const [f]=barriers;
  assert.equal(f.panel,'wire');
  assert.deepEqual(f.p.slice(1,-1),barrier.p.slice(0,-1));
  assert.ok(Math.abs(f.p[0][1]-f.p.at(-1)[1])>1.7);
  const plan=planArea(pitch,chunkIndex);
  assert.ok(plan.a>10.7 && plan.d>6.2);
  for (const u of [-plan.a,plan.a]) for (const v of [-plan.d,0,plan.d])
    assert.ok(pointInPolygon(...worldPoint(plan,u,v),pitch.o));
});

test('seven attached rooftops stay within their plots at every distance',()=>{
  const row=buildings.filter(f=>f.t==='residential' && f.r==='gabled' &&
    f.o.every(([x,z])=>x>590 && x<606 && z>=-213 && z<=-134));
  assert.equal(row.length,7);
  stampPartyWalls(row);
  for (const house of row) {
    const roof=roofOf(house,'tenement');
    assert.equal(roof.terrace,true,JSON.stringify(house.o));
    const S=shapeOf(house), slope=String(roofPin(roof.style));
    const along=(S.L>=S.W)!==roof.swap;
    assert.ok(Math.abs(along ? S.uz : S.vz)>.99);
    for (const opts of [{bare:true},{},{soffit:true}]) {
      let area=0, pin;
      const sink={
        pinTo(...uv) {pin=String(uv);},
        triFacing(...p) {
          assert.ok(p.every(Number.isFinite));
          if (pin!==slope) return;
          const triangle=[0,3,6].map(i=>[p[i],p[i+2]]);
          const x=(p[0]+p[3]+p[6])/3, z=(p[2]+p[5]+p[8])/3;
          assert.ok(pointInPolygon(x,z,house.o));
          area+=Math.abs(polygonArea(triangle));
        },
      };
      assert.ok(roofInto(sink,house,'tenement',roof,house.h,[.6,.5,.4],house.lv,{...opts,tri}));
      assert.ok(Math.abs(area-S.area)<.001);
    }
    for (const extra of [{rd:90},{ro:'along'},{_pw:null},{rh:4}]) {
      const other={...house,_roof:null,...extra};
      assert.ok(!roofOf(other,'tenement').terrace);
    }
  }
});
