import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {worldAt,BASE,island,gates} from '../js/palac/plan.js';
import {units} from '../js/palac/units.js';
import {WorldRepairs,EMPTY_MS,UNUSED_MS} from '../js/world-repairs.js';
import {RoomChanges} from '../js/room-changes.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Scene}=await import('three');
const {Interiors}=await import('../js/interiorsim.js');
const {streamPalac}=await import('../js/palac/world.js');
const {dressNearby}=await import('../js/palac/fashion/stock.js');
const {shotPath,applySurface}=await import('../js/foot-trace.js');
const focus=worldAt(46,31),far=worldAt(3000,30);
const shot={kind:'bullet',damage:30};

// Real batches, room callbacks and weapon queries. Only the text canvas
// needs a stand-in when there is no browser.
function start(t,repairs,detail=true,load=true){
  const scene=new Scene(),city={buildings:[{n:'Palác Pardubice'}]};
  const world={scene,repairs,terrain:{ready:()=>true},surfaceY:()=>({y:220}),heightAt:()=>210};
  const sim=world.interiors=Object.assign(Object.create(Interiors.prototype),{
    world,city,scene,prefetch:detail,models:new Map()
  });
  const stream=(pos=focus)=>{
    const previous=globalThis.document;
    const ctx=new Proxy({measureText:()=>({width:200}),createLinearGradient:()=>({addColorStop(){}})},
      {get:(target,key)=>target[key]??(()=>{})});
    globalThis.document={createElement:()=>({getContext:()=>ctx})};
    try{do{streamPalac(sim,pos);}while(sim.palac?.todo.size);}
    finally{if(previous)globalThis.document=previous;else delete globalThis.document;}
  };
  t.after(()=>sim.palac?.dispose());
  stream(load?focus:worldAt(550,31));
  const get=id=>sim.palac.k.fittings.pieces.get(id);
  return {sim,world,stream,get};
}

function aim(piece,dist=.6,x=1,z=0,height){
  const b=piece.boxes[0],target=worldAt(b.u,b.v);
  const o={...worldAt(b.u+x*dist,b.v+z*dist),y:BASE+(height??(b.y+b.top)/2)};
  const d={x:(target.x-o.x)/dist,y:0,z:(target.z-o.z)/dist};
  return [o,d,dist*2];
}
function vertices(piece){
  return piece.spans.map(({attr,start,count})=>attr.array.slice(start,start+count));
}
function collapsed(piece){
  return vertices(piece).every(v=>v.every((x,i)=>x===v[i%3]));
}
function shoot(client,id,ray){
  const piece=client.get(id),[o,d,range]=ray??aim(piece);
  const hit=shotPath(client.world,o,d,o,range).hit;
  assert.equal(hit?.object?.box?.hitFixture,piece.hit,id);
  const result=applySurface(client.world,hit,'bullet',30);
  assert.ok(result.destroyed&&hit.object.box.dead&&collapsed(piece),id);
  return result;
}

test('All shopfronts, corner displays, showcases and mirrors have individually hittable glass',t=>{
  const c=start(t),{pieces}=c.sim.palac.k.fittings;
  const seen=new Set();
  for(const p of pieces.values()){
    assert.ok(p.boxes.length&&p.spans.length&&p.id.length<=90,p.id);
    assert.ok(p.spans.every(span=>!seen.has(span)&&seen.add(span)));
    if(p.kind!=='glass')continue;
    const b=p.boxes[0],x=b.w<b.d?b.du:-b.dv,z=b.w<b.d?b.dv:b.du;
    const ray=aim(p,Math.min(b.w,b.d)+.015,x,z);
    assert.equal(c.sim.traceImpact(...ray)?.box.hitFixture,p.hit,p.id);
  }
  for(const b of new Set([...c.sim.palac.solid.cells.values()].flat())){
    if(b.fixture)assert.equal(pieces.get(b.fixture.id),b.fixture);
  }
  for(const unit of units){
    if(island(unit)){
      if(['stand','kiosk'].includes(unit.kind))assert.equal(c.get(unit.id+'.island.case')?.kind,'glass');
      continue;
    }
    const front=[...pieces.values()].filter(p=>p.id.startsWith(unit.id+'.front'));
    assert.ok(front.length>=2&&front.every(p=>p.kind==='glass'),unit.name);
  }
  for(const g of gates)for(const side of [-1,1])
    assert.equal(c.get('gate'+g.side+'.'+g.u+'.'+g.v+'.'+side)?.kind,'glass');
  for(const id of ['181.front0','181.front2','181.mirror0','bay0.135.3.5.0','gateE.171.10.4.1']){
    const p=c.get(id),b=p.boxes[0],x=b.w<b.d?b.du:-b.dv,z=b.w<b.d?b.dv:b.du;
    const ray=aim(p,Math.min(b.w,b.d)+.015,x,z);
    const result=shoot(c,id,ray);
    assert.equal(result.stage,3);
    assert.notEqual(c.sim.traceImpact(...ray)?.box.hitFixture,p.hit);
  }
});

test('Shoes in streamed cells disappear with the rack and come back after repair',t=>{
  const c=start(t),k=c.sim.palac.k,rack=c.get('84.rack1');
  const fill=()=>{for(let i=0;i<60;i++)dressNearby(k,65.75,29.3,0);};
  const count=()=>[...rack.stockCells].reduce((n,cell)=>n+cell.group.children.reduce(
    (total,m)=>total+m.geometry.attributes.position.count,0),0);
  fill();
  const before=count();
  k.fittings.change(rack,true);fill();
  assert.ok(count()<before&&collapsed(rack));
  k.fittings.change(rack,false);fill();
  assert.equal(count(),before);
  assert.ok(!collapsed(rack));
});

test('A showcase protects the merchandise, and bottles are separate targets even without a repair service',t=>{
  const c=start(t);
  for(const base of ['42.counter','150.island']){
    const item=c.get(base+'.item0'),ray=aim(item,1,0,1);
    assert.equal(shoot(c,base+'.case',ray).stage,3);
    assert.ok(!item.hidden);
    shoot(c,item.id,ray);
    assert.ok(!c.get(base+'.item1').hidden&&!c.get(base).hidden);
    assert.equal(c.sim.traceImpact(...ray),null);
  }
  const bottle=c.get('181.rack0.bottle1.926.1');
  shoot(c,bottle.id,aim(bottle,.45,-1,0));
  assert.ok(!c.get('181.rack0').hidden);
  assert.ok(!c.get('181.rack0.bottle1.926.2').hidden);
});

test('A shot removes only the winning pane, its solid and its reflection vertices, then restores exactly',t=>{
  let now=1000;
  const repairs=new WorldRepairs(()=>now),c=start(t,repairs);
  const {sim,get}=c,id='57.front-1.2',pane=get(id),next=get('57.front-1.1');
  const ray=aim(pane,1),original=vertices(pane),neighbor=vertices(next);
  const pos=worldAt(pane.boxes[0].u,pane.boxes[0].v);
  const blocked=()=>sim.pushOut({...pos},.36,BASE+.49,BASE+1.75);
  const occupied=()=>sim.occupied(pos.x,BASE+1.5,pos.z,.02);
  const hit=sim.traceImpact(...ray);
  assert.equal(hit.box.hitFixture,pane.hit);
  assert.equal(sim.traceImpact(ray[0],ray[1],.9),null);
  for(const invalid of [{...shot,damage:0},{...shot,damage:NaN},{...shot,kind:'look'}])
    assert.equal(sim.applyImpact(hit,invalid).handled,false);
  assert.ok(blocked()&&occupied());
  assert.equal(repairs.entries.size,0);
  assert.equal(shoot(c,id,ray).pane,true);
  assert.equal(sim.applyImpact(hit,shot).destroyed,false);
  assert.equal(sim.traceImpact(...ray),null);
  assert.ok(!blocked()&&!occupied());
  assert.equal(sim.traceImpact(...aim(next)).box.hitFixture,next.hit);
  assert.deepEqual(vertices(next),neighbor);
  const debris=sim.palac.k.fittings.debris;
  const pool=debris.pools.get(pane.group);
  assert.ok(pool.mesh.count>0);
  for(let i=0;i<80;i++)debris.step(.02);
  assert.ok(pool.items.every(f=>f.y===f.floor&&f.y>=0&&f.y<.1));
  assert.equal(repairs.entries.size,1);
  now+=UNUSED_MS-300;
  repairs.tick(focus);
  assert.equal(sim.traceImpact(...ray),null);
  now+=300;
  repairs.tick(focus);
  assert.ok(blocked()&&occupied());
  assert.equal(sim.traceImpact(...ray).box.hitFixture,pane.hit);
  assert.deepEqual(vertices(pane),original);
  assert.equal(pool.mesh.count,0);
});

test('A product leaves an open slot. The rack hides its remaining stock and restores independently',t=>{
  const repairs=new WorldRepairs(),c=start(t,repairs,false);
  const id='57.rack-1.1.9',rack=c.get(id),item=c.get(id+'.item2.1'),other=c.get(id+'.item2.2');
  const slot=aim(item,1,0,1),board=aim(rack,1,0,1,1.4);
  const pos=worldAt(rack.boxes[0].u,rack.boxes[0].v);
  const blocked=()=>c.sim.pushOut({...pos},.36,BASE+.49,BASE+1.75);
  const original=vertices(other);
  shoot(c,item.id,slot);
  assert.equal(c.sim.traceImpact(...slot),null);
  assert.ok(blocked()&&!other.hidden&&!rack.hidden);
  shoot(c,id,board);
  assert.equal(c.sim.traceImpact(...board),null);
  assert.ok(!blocked()&&collapsed(other));
  repairs.notify('palac-shelf:'+id,null,pos);
  assert.ok(blocked()&&item.hidden&&collapsed(item));
  assert.deepEqual(vertices(other),original);
  assert.equal(c.sim.traceImpact(...slot),null);
  repairs.notify('palac-prop:'+item.id,null,pos);
  assert.equal(c.sim.traceImpact(...slot).box.hitFixture,item.hit);
});

test('Room changes replay before streaming, across quality levels and reload, without echoes or stale collisions',t=>{
  let now=2000;
  const sent=[];
  function client(uid,detail,load){
    const repairs=new WorldRepairs(()=>now);
    const room=new RoomChanges({uid,net:{sendEvent:e=>sent.push(e.row)}});
    repairs.connect(room);
    return {...start(t,repairs,detail,load),repairs,room};
  }
  const a=client('a',true,true),b=client('b',false,false);
  const ids=['57.front-1.2','57.rack-1.1.9.item2.1','57.rack-1.1.9'];
  shoot(a,ids[0]);
  shoot(a,ids[1],aim(a.get(ids[1]),1,0,1));
  shoot(a,ids[2],aim(a.get(ids[2]),1,0,1,1.4));
  assert.deepEqual(sent.map(row=>row[1].split(':')[0]),['palac-glass','palac-prop','palac-shelf']);
  for(const row of sent){
    assert.ok(b.room.accept(structuredClone(row)));
    assert.ok(!b.room.accept(structuredClone(row)));
  }
  assert.ok(!b.get(ids[0]));
  const unrelated='57.front1.1';
  b.repairs.notify('palac-glass:'+unrelated,{broken:true},far);
  const pending=a.get('57.front1.2').boxes[0];
  b.repairs.notify('palac-glass:57.front1.2',{broken:true},worldAt(pending.u,pending.v));
  b.repairs.notify('palac-glass:57.front1.2',null,focus);
  for(let run=0;run<2;run++){
    b.stream();
    for(const id of ids)assert.ok(b.get(id).broken&&collapsed(b.get(id)));
    assert.equal(b.sim.traceImpact(...aim(b.get(ids[0]))),null);
    assert.ok(!b.get(unrelated).hidden&&!b.get('57.front1.2').hidden);
    if(!run){
      b.stream(far);
      assert.equal(b.repairs.listeners.get('palac-glass').size,0);
    }
  }
  const pane=b.get(unrelated),pos=worldAt(pane.boxes[0].u,pane.boxes[0].v);
  for(const data of [{broken:'yes'},{broken:true,other:true},true,{}])
    b.repairs.notify('palac-glass:'+unrelated,data,pos);
  b.repairs.notify('palac-prop:'+unrelated,{broken:true},pos);
  assert.equal(pane.hidden,false);
  const peer=new Map([['a',{state:focus}]]);
  b.repairs.tick(far,peer);
  now+=EMPTY_MS;
  b.repairs.tick(far,peer);
  assert.ok(b.get(ids[0]).hidden);
  now+=500;
  b.repairs.tick(far);
  now+=EMPTY_MS;
  b.repairs.tick(far);
  for(const id of ids)assert.ok(!b.get(id).hidden&&!collapsed(b.get(id)));
  assert.equal(b.room.rows.size,0);
  assert.equal(sent.length,3);
});
