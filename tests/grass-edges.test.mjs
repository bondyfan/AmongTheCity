import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {GrassMask} from '../js/grassmask.js';
import {runwayFrame} from '../js/airport-lights-plan.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {Grass} = await import('../js/grass.js');
const {Scene, ShaderLib, MeshLambertMaterial} = await import('three');
const {WEATHER} = await import('../js/weather-material.js');
const {GRASS_SEASON} = await import('../js/grass-colour.js');
const {surfaceMaterial} = await import('../js/surfaces.js');
const {orthoDetail} = await import('../js/orthodetail.js');

function field(roads,other={}) {
  const cell={roads,buildings:[],trees:[],paved:[],water:[],green:[],rails:[],...other};
  return {chunkIndex:new Map([['0,0',cell]])};
}

test('both sides of a slanted runway are bare inside and plantable one centimetre beyond the edge',()=>{
  const p=[[0,51.25],[120,56.9]], frame=runwayFrame(p);
  const city=field([{t:'runway',w:75,p}]);
  const m=new GrassMask(city);
  m._build('0,0');
  for(const sign of [-1,1]) for(let i=40;i<1150;i++) {
    for(const delta of [-.01,.01]) {
      const {x,z}=frame.at(i*.1,sign*(37.5+delta));
      assert.equal(m.heightAt(x,z)>0,delta>0);
    }
  }
});

test('projected roots stay off both crossing paths, pavement and open water',()=>{
  const city=field([{t:'path',w:4,p:[[0,60],[120,60]]},{t:'path',w:3,p:[[60,0],[60,120]]}],{
    water:[{o:[[50,62],[54,62],[54,69],[50,69]]}],
    paved:[{o:[[75,62],[78,62],[78,69],[75,69]]}],
  });
  const grass=new Grass(new Scene(),{terrain:{heightAt:()=>224,ready:()=>true}},city);
  grass.mask._build('0,0');
  grass._start(60,60);
  grass._fill(Infinity);
  const near=grass.layers[0], a=near.mesh.instanceMatrix.array;
  let left=0,right=0;
  for(let i=0;i<near.full;i++){
    const x=a[i*16+12],z=a[i*16+14];
    assert.ok(Math.abs(z-60)>=2 && Math.abs(x-60)>=1.5);
    assert.ok(!(z>62 && z<69 && ((x>50 && x<54)||(x>75 && x<78))));
    if(z>62 && z<62.15)left++;
    if(z<58 && z>57.85)right++;
  }
  assert.ok(left>100 && right>100);
  grass.setEnabled(false);
});

test('uses the surveyed pavement, including a wider bus bay, without the old bare margin',()=>{
  const both=v=>[[v,v],[v,v]];
  const _vg={ds:120,n:2,w:both(17),t:both(1),d:both(0),u:[1,1],lv:true};
  const m=new GrassMask(field([{w:8,t:'residential',d:true,p:[[0,60],[120,60]],_vg,_bays:[60,-1]}]));
  m._build('0,0');
  for(const [x,z] of [[15,65.7],[60,68.7]]) {
    assert.equal(m.heightAt(x,z-.01),0);
    assert.ok(m.heightAt(x,z+.01)>0);
  }
});

test('blades, mapped ground and aerial imagery read one live seasonal palette',()=>{
  const g=new Grass(new Scene(),{},{});
  for(const mat of [g.layers[0].mat,g.layers[1].mat,surfaceMaterial(),orthoDetail(new MeshLambertMaterial())]){
    const source=mat.isMeshStandardMaterial?ShaderLib.standard:ShaderLib.lambert;
    const shader={...source, uniforms:{}};
    mat.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uWeather,WEATHER);
    assert.ok((shader.vertexShader+shader.fragmentShader).includes(GRASS_SEASON));
    mat.dispose();
  }
});
