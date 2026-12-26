import { register } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { packVertices } from '../js/webgpu/geometry.js';
import { forecourt } from '../js/pardubice-square.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Group,Mesh }=await import('three');
const { decode,encode }=await import('../js/geomcodec.js');
const { Kit,LandmarkSink,K }=await import('../js/landmarkskit.js');
const { pernerSquare }=await import('../js/pardubice-forecourt.js');
const { landmarkMaterial }=await import('../js/landmarksmat.js');
const { shader }=await import('../js/webgpu/shaders.js');
const tile=tx=>decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/'+tx+'_-1.atc',import.meta.url))));
const tiles=[tile(0),tile(-1)];

test('Perner granite keeps its three finishes and terrain normals through chunk and WebGPU packing',()=>{
  const ground=221;
  const sink=new LandmarkSink();
  pernerSquare(new Kit(sink,ground,{heightAt:(x,z)=>ground+.015*x-.023*z}));
  const mats={landmark:landmarkMaterial()};
  const group=new Group().add(new Mesh(sink.geo(),mats.landmark));
  const mesh=decode(encode(group,mats),mats).children[0];
  const a=mesh.geometry.attributes;
  const stream=packVertices(a);
  const bytes=new Int8Array(stream.buffer);
  const counts=[0,0,0,0];
  assert.ok(a.uv1.normalized);
  for(let i=0;i<stream.length;i+=36) {
    if(Math.round(stream[i+6]*16)!==K.paving)continue;
    const mark=Math.round(stream[i+9]*4);
    counts[mark]++;
    for(const k of [i,i+12,i+24]){
      assert.equal(stream[k+7],0);
      assert.equal(stream[k+8],0);
      assert.ok(Math.abs(stream[k+9]-mark/4)<.00002);
      if(mark===0)continue;
      assert.equal(bytes[k*4+16],-2);
      assert.equal(bytes[k*4+17],127);
      assert.equal(bytes[k*4+18],3);
    }
  }
  assert.ok(counts[0]>0,'hall floor has no outdoor treatment');
  // Within a bay there are five segments on each axis. Both directions
  // have two dark courses. The cross strip owns their intersection.
  assert.deepEqual(counts.slice(1),[9,6,10].map(n=>n*2*12*4));
  assert.ok(shader.includes('pernerStone(v.position,n,base,v.params.z,dx,dy)'));
  assert.ok(shader.includes('vec2f('+forecourt.across+','+forecourt.depth+')'));
});

test('only the high glass with physical frames has sub-metre lights on the north wall',async()=>{
  const { landmarkOf,LandmarkBatch }=await import('../js/landmarks.js');
  const station=tiles.flatMap(t=>t.buildings).find(b=>b.t==='train_station' && landmarkOf(b)?.id==='nadrazi');
  const batch=new LandmarkBatch();
  batch.add(landmarkOf(station),station,221.6);
  const {position,uv,uv1,normal}=batch.geo().attributes;
  let high=0,low=0;
  for(let i=0;i<position.count;i+=3) {
    if(uv.getX(i)!==K.glassDark/16 || normal.getZ(i)>-.98)continue;
    const x=position.getX(i), depth=position.getZ(i)+91.29-.021*(x-28);
    if(x<=-27 || x>=70 || depth<=-5.7 || depth>=.22)continue;
    const rise=Math.max(position.getY(i+1),position.getY(i+2))-position.getY(i);
    const lights=8*Math.max(uv1.getY(i+1),uv1.getY(i+2));
    if(lights===8)high++;
    else low++;
    assert.equal(rise<lights,lights===8);
  }
  assert.equal(high,30*2);
  assert.equal(low,(13+10)*2);
  assert.ok(shader.includes('hallGlass && span.y<g.y'));
});

test('both one-way concrete strips use the same lane width through their turns',()=>{
  const roads=tiles.flatMap(t=>t.roads);
  for(const [x,z] of [[-38.4,-126.1],[7.5,-125.5],[70.5,-124.5],[-27,-131.9],[21.9,-131],[97.6,-139.7]]){
    const lane=roads.find(r=>r.p[0][0]===x && r.p[0][1]===z && r.s==='concrete');
    assert.deepEqual([lane.t,lane.w,lane.ow],['service',3.6,1]);
  }
  assert.ok(shader.includes('streetUV=vec2f(v.uv.x,0.)'));
  assert.ok(shader.includes('abs(v.uv.x-laneU)<.0001+pixel.x'),'allow a covered MSAA sample off the pixel centre');
});
