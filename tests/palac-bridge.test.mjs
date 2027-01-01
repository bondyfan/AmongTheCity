import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { INTERIOR,WALK } from '../js/config.js';
import { streetPlan } from '../js/interiors.js';
import { emitBalconies } from '../js/pieces.js';
import { BASE,H,local,worldAt } from '../js/palac/plan.js';
import { entrance,gallery,west,east,bridgeClearance } from '../js/palac/bridge-plan.js';
import { bridgeOutline,bridgeWay,galleryEdge } from '../js/palac/bridge-site.js';
import { drawBridge } from '../js/palac/bridge.js';
import { Solids } from '../js/palac/physics.js';
import { exterior } from '../js/palac/facade.js';
import { hall } from '../js/palac/gallery.js';
import { units } from '../js/palac/units.js';
import { shop } from '../js/palac/shops.js';

test('Palackého replaces just the raised ways, gallery outline and glass pavilion',()=>{
  const read=path=>readFileSync(new URL('../public/data/'+path,import.meta.url));
  for(const tile of [decodeMap(gunzipSync(read('regions/cz/tiles/0_-1.atc'))),JSON.parse(read('tiles/0_-1.json'))]){
    const paths=tile.roads.filter(bridgeWay);
    assert.deepEqual(paths.map(x=>x.t).sort(),['footway','footway','footway','steps','steps']);
    assert.ok(paths.every(x=>x.br&&bridgeWay({...x,p:[...x.p].reverse()})));
    assert.ok(!bridgeWay({...paths[0],br:0}));
    assert.ok(!bridgeWay({...paths[0],p:[paths[0].p[0],[875,-482]]}));
    assert.deepEqual(tile.buildings.filter(bridgeOutline).map(x=>x.o.length).sort((a,b)=>a-b),[6,18]);
    const neighbours=tile.buildings.filter(b=>!bridgeOutline(b)&&b.o.some((a,i)=>galleryEdge(a,b.o[(i+1)%b.o.length])));
    assert.deepEqual(neighbours.map(b=>b.n).sort(),['BOVYS','Nejlebnější potraviny']);
    for(const [i,b] of neighbours.entries()){
      b._id=i+1;
      const plan=streetPlan(b,[],neighbours,220.3);
      const pieces=Object.assign([],{_seed:b._id,_seq:0});
      emitBalconies(pieces,{...plan,wallHex:0xcccccc});
      const front=pieces.filter(p=>p.balcony&&local(p.x,p.z).v> -49.55);
      assert.ok(front.length,'upper flats keep their balconies');
      assert.ok(front.every(p=>p.y-p.hy>BASE+gallery+INTERIOR.headroom));
    }
  }
});

const street=220.3,s=new Solids();
s.ramps(()=>street);
const k={solids:s,box(u,v,y,w,d,h,col,m,solid){
  if(solid)s.add(u,v,y,w,d,h,solid===true?'wall':solid);
},quad(){},sign(){}};
exterior(k);
drawBridge(k,s.bridge);
hall(k,1);
for(const t of units)if(t.level===1&&t.u<110&&t.u+t.w>80)shop(k,t,true);

const floor=(p,y)=>s.floor(p.x,p.z,y+INTERIOR.stepUp);
function walk(route,start,end){
  let y=start;
  for(let i=1;i<route.length;i++){
    const [u,v]=route[i-1],[x,z]=route[i],n=Math.ceil(10*Math.hypot(x-u,z-v));
    for(let j=0;j<=n;j++){
      const a=u+(x-u)*j/n,b=v+(z-v)*j/n,p=worldAt(a,b);
      assert.ok(!s.push(p,WALK.radius,y+INTERIOR.stepUp-.06,y+INTERIOR.headroom),'blocked at '+[a,b,y]);
      const h=floor(p,y);
      assert.ok(Math.abs(h-y)<.2,'step at '+[a,b,y,h]);
      y=h;
    }
  }
  assert.ok(Math.abs(y-end)<.2);
}

for(const [name,start,path] of [
  ['mall stairs',street,[[88.1,-2.15],[80.8,-2.15],[80.8,-4.05],[entrance,-4.05]]],
  ['ramp',street,[[east+.05,-39.6],[111.85,-39.6],[111.85,-37.4],[entrance,-37.4]]],
  ['west stairs',street,[[46.45,-49.6],[46.45,-55],[48.35,-55],[48.35,-47.9],[entrance,-47.9]]],
  ['east gallery',BASE+gallery,[[147,-47.9],[entrance,-47.9]]]
]){
  test(name+' connects to the first floor in both directions',()=>{
    const route=[...path,[entrance,15],[100,15]];
    walk(route,start,BASE+H);
    walk(route.reverse(),BASE+H,start);
  });
}

test('rails keep walkers on the deck and leave a continuous street underneath',()=>{
  for(const u of [west,east])assert.ok(s.push(worldAt(u,-13),WALK.radius,BASE+H+.49,BASE+H+1.72));
  for(let u=87;u<97;u+=.25)for(let v=-17;v<=-9;v+=.5){
    const p=worldAt(u,v);
    assert.equal(floor(p,street),-Infinity);
    assert.ok(!s.pushVehicle(p,1,street));
    if(u>west&&u<east)assert.equal(floor(p,BASE+H),BASE+H);
  }
  assert.ok(s.pushVehicle(worldAt(entrance,-21.5),.9,street));
  assert.ok(s.push(worldAt(entrance,0),WALK.radius,BASE+.49,BASE+1.72));
});

test('trees beside Palackého leave both stairs, the span and ramp clear',()=>{
  const clear=(u,v)=>{const p=worldAt(u,v);return bridgeClearance(p.x,p.z,1.8);};
  for(const [u,v] of [[82,-5.5],[46,-52],[94.8,-41],[92,-28],[111,-38]])assert.ok(clear(u,v));
  assert.ok(!clear(105,-22));
});
