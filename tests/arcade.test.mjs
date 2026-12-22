import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {buildingPlan} from '../js/interiors.js';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {BuildingModel}=await import('../js/destructible.js');
const {localLight}=await import('../js/roomlight.js');
function feature(id=141562714){
  return {_id:id,t:'residential',r:'gabled',rp:'#7e5b5b',lv:4,h:13.6,
   o:[[633,-222.2],[642.7,-222],[643.2,-222],[643.1,-214.8],[642.9,-199.9],[642.8,-189.8],[642.6,-172.5],[632.4,-172.7],[632.5,-189.8]],
   _ent:{i:8,len:32.403857795,x:632.75,z:-206,nx:-.99988094642785,nz:-.015430261518948,t:.5,w:2}};
}
test('Street entrance faces the stair landing, with no lift or furniture across the passage',()=>{
 const f=feature(),p=buildingPlan(f,[],[],220.09560749);
 assert.ok(p.arcade);
 assert.ok(p.lift);
 assert.ok(p.lift.shaft.v1<p.floors[0].corridorV);
 p.cells={atlas:null,pin:[0,0]};
 const m=new BuildingModel(new T.Scene(),f,p,{}, {shellOnly:true});
 m.addShell();
 for(const _ of m.ensureInteriorGen()){}
 const {x,z,nx,nz}=p.entrance, y=p.floors[0].y;
 for(let side of [-.32,0,.32])for(let i=-8;i<=78;i++){
   let point={x:x-nx*i/10+nz*side,z:z-nz*i/10-nx*side};
   assert.equal(m.pushOut(point,.31,y+.49,y+1.79),false,'clear at '+i+' '+side);
   assert.ok(Math.abs(m.supportY(point.x,point.z,y+.44)-y)<.18,'floor '+i);
 }
 assert.equal(p.floors[0].stair.y1,p.floors[1].y);
 m.dispose();
});
test('Identical footprint with another identity keeps the standard plan',()=>{
 const p=buildingPlan(feature(514),[],[],220.09);
 assert.ok(!p.arcade);
});
test('A reused shader source declares and calls the flat light only once',()=>{
 const m=new T.MeshLambertMaterial();
 localLight(m);
 const s={uniforms:{},fragmentShader:'void main() {\n#include <opaque_fragment>\n}'};
 m.onBeforeCompile(s);
 m.onBeforeCompile(s);
 assert.equal(s.fragmentShader.split('uniform vec4 flatOrigin').length,2);
 assert.equal(s.fragmentShader.split('shadeFlat(outgoingLight').length,2);
 m.dispose();
});
