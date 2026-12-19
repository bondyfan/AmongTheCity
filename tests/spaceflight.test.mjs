import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MISSIONS, entryAt, telemetry, layer } from '../js/spaceflight/profile.js';
import { CAPE_PADS } from '../js/cape/site.js';
import { REGIONS, unproject } from '../js/regions.js';
import { coastView, detailRatio, surveyKm, surveyMaps } from '../js/spaceflight/coast.js';

test('each pad uses its own centred colour and infrared surveys',()=>{
  const dir=new URL('../public/assets/spaceflight/',import.meta.url);
  for(const pad of CAPE_PADS) {
    const {lat,lon}=unproject(pad.x,pad.z,REGIONS['us-cape']);
    const [south,west]=pad.id==='lc39a'?[28.5883,-80.62413]:[28.542,-80.59720];
    assert.ok(Math.abs(lat-(south+.02))<1e-6 && Math.abs(lon-(west+.02))<1e-6);
    const maps=surveyMaps(pad.id);
    for(const name of [maps.marsh,maps.apron,maps.infrared]) assert.ok(name.startsWith(pad.id+'-'));
    for(const name of Object.values(maps)) {
      const jpg=readFileSync(new URL(name+'.jpg',dir));
      assert.equal(jpg.readUInt16BE(0),0xffd8,name);
      // The service appends metadata after the JPEG end marker. The
      // baseline frame contains the dimensions and number of channels.
      const frame=jpg.indexOf(Buffer.from([0xff,0xc0]));
      assert.ok(frame>0 && jpg.lastIndexOf(Buffer.from([0xff,0xd9]))>frame,name);
      assert.deepEqual([jpg.readUInt16BE(frame+5),jpg.readUInt16BE(frame+7),jpg[frame+9]],
        [2048,2048,name.endsWith('-ir')?1:3],name);
    }
  }
});

test('the launch survey covers the lagoons before the low altitude chase view',()=>{
  assert.equal(coastView(0,15).survey,0);
  assert.equal(coastView(0,65).survey,1);
  assert.ok(coastView(0,65).foreground>120); // actual tower and vehicle stay in front
  for(const m of Object.values(MISSIONS)) {
    let last=coastView(0,0);
    for(let i=1;i<=600;i++){
      const {h}=telemetry(m,i/60);
      const next=coastView(h,h+45);
      assert.ok(next.blend>=last.blend && next.blend-last.blend<.03);
      assert.ok(next.foreground<=last.foreground);
      if(h>=200) assert.ok(next.blend>.95 && next.survey===1);
      last=next;
    }
    assert.equal(last.blend,1);
  }
  for(const km of surveyKm) {
    assert.ok(km>3.9 && km<4.5);
    assert.ok(km*1000/(2048*detailRatio)<.7);
  }
});

test('Cape lift entrances agree with the two pads, directions and local imagery',()=>{
  const cape=REGIONS['us-cape'];
  assert.deepEqual(CAPE_PADS.map(p=>p.id).sort(),Object.keys(MISSIONS).sort());
  for(const pad of CAPE_PADS) {
    const player={pos:{...pad.entry},y:pad.groundY,grounded:true};
    assert.equal(entryAt(CAPE_PADS,player),pad);
    assert.equal(entryAt(CAPE_PADS,{...player,grounded:false}),undefined);
    assert.equal(entryAt(CAPE_PADS,{...player,y:pad.seatY}),undefined);
    assert.equal(entryAt(CAPE_PADS,{...player,pos:pad}),undefined);
    const start=cape.spawns[pad.id];
    assert.ok(Math.hypot(start.x-pad.entry.x,start.z-pad.entry.z)<160);
    assert.equal(pad.seatY-pad.baseY,65);
    const ll=unproject(pad.x,pad.z,cape);
    assert.ok(ll.lat>28.49 && ll.lat<28.71 && ll.lon> -80.71 && ll.lon< -80.49);
  }
});

test('each layer changes at the stated game altitude',()=>{
  for(const [h,a,b] of [[12000,'Troposféra','Stratosféra'],[50000,'Stratosféra','Mezosféra'],
      [85000,'Mezosféra','Termosféra'],[700000,'Termosféra','Exosféra']]) {
    assert.equal(layer(h-.01),a);
    assert.equal(layer(h),b);
  }
});

for(const m of Object.values(MISSIONS)) {
  test(m.name+' has a continuous, monotone ascent, a level orbit and no thrust after cutoff',()=>{
    let prev=telemetry(m,-10);
    const layers=new Set();
    for(let i=-540;i<=60*(m.orbit+6);i++) {
      const t=i/60,f=telemetry(m,t);
      assert.ok(f.h>=prev.h && f.h-prev.h<380 && f.h<=m.altitude);
      assert.ok(f.pitch>=prev.pitch && f.pitch<=Math.PI/2);
      assert.ok(f.downrange>=prev.downrange && f.downrange-prev.downrange<1.2);
      assert.ok(f.thrust>=0 && f.thrust<=1);
      if(t<0) assert.equal(f.h,0);
      if(t>=m.cutoff) assert.equal(f.thrust,0);
      if(t>=m.orbit) { assert.ok(f.orbit);assert.equal(f.h,m.altitude); }
      layers.add(f.layer);
      prev=f;
    }
    assert.equal(layers.size,m.heavy?5:4);
    assert.equal(telemetry(m,1e5).h,m.altitude);
    const reset=telemetry(m,-9);
    assert.equal(reset.orbit,false);
    assert.equal(reset.thrust,0);
    assert.equal(reset.downrange,0);
  });
  test(m.name+' stages in the right order with a gap between burns',()=>{
    assert.equal(telemetry(m,m.core).thrust,0);
    assert.equal(telemetry(m,m.core+1).thrust,0);
    assert.equal(telemetry(m,m.core+3).thrust,1);
    assert.match(telemetry(m,m.core+.1).event,/1\. stupně/);
    if(m.heavy) {
      assert.ok(m.side<m.core);
      assert.match(telemetry(m,m.side+.1).event,/bočních/);
    } else assert.equal(m.side,Infinity);
    assert.match(telemetry(m,m.cutoff).event,/kabiny/);
    assert.ok(!telemetry(m,m.orbit-.001).orbit);
    assert.equal(telemetry(m,m.orbit).event,'Oběžná dráha');
  });
}
