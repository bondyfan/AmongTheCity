import test from 'node:test';
import assert from 'node:assert/strict';
import { crowdDensity, crowdSurface } from '../js/characters/crowd-lod.js';

const [close, street, far] = [0,1,2].map(hgLevel=>({userData:{hgLevel}}));
const av = {
  geometry:street, farGeometry:far,
  selectDetail:()=>close, selectStreet:()=>street,
};
const wide = {projectionMatrix:{elements:[0,0,0,0,0,1.5]}};
const zoom = {projectionMatrix:{elements:[0,0,0,0,0,4.33]}};

test('a changing crowd does not oscillate around either threshold',()=>{
  let density=0;
  assert.deepEqual([27,28,21,55,56,42,41,20,17].map(n=>density=crowdDensity(density,n)),
    [0,40,40,40,80,80,40,40,0]);
});

test('near people and zoom keep their normal streamed detail and motion source',()=>{
  assert.equal(crowdSurface(av,street,3**2,wide,157),close);
  assert.equal(crowdSurface(av,far,4.8**2,zoom,157),close);
  assert.equal(crowdSurface(av,street,4.8**2,wide,157),street);
  assert.equal(crowdSurface(av,street,4.8**2,wide,24),close);
  const pending={...av,selectDetail:(d2,current)=>{
    assert.equal(d2,4);
    assert.equal(current,far);
    return street;
  }};
  assert.equal(crowdSurface(pending,far,4,wide,100),street);
});

test('both transitions remember which surface is already showing',()=>{
  const lod=(current,d)=>crowdSurface(av,current,d*d,wide,100);
  assert.equal(lod(close,4.1),close);
  assert.equal(lod(street,4.1),street);
  assert.equal(lod(street,6.8),street);
  assert.equal(lod(far,6.8),far);
  assert.equal(lod(close,10),far);
});

test('back rows skip both downloads, older HG files keep their built-in street surface',()=>{
  const legacy={geometry:street,farGeometry:far,selectDetail:()=>assert.fail('unexpected download')};
  assert.equal(crowdSurface(legacy,far,5**2,wide,120),street);
  const streamed={...legacy,selectStreet:()=>assert.fail('unexpected download')};
  assert.equal(crowdSurface(streamed,street,8**2,wide,120),far);
});
