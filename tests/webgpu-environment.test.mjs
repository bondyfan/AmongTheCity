import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {fencePanel} from '../js/fence-panel.js';
import {grassBedUniforms,publishRoots,ROOT_SPAN} from '../js/grass-bed.js';
import {packRoots,uploadRoots} from '../js/webgpu/grass-roots.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {buildChunkMeshes,makeMaterials}=await import('../js/meshes.js');
const {encode,decode}=await import('../js/geomcodec.js');
const {packVertices}=await import('../js/webgpu/geometry.js');

test('the map importer retains the type of panel without relabelling noise barriers',async()=>{
  const {extractTile}=await import('../scripts/lib/osm-features.mjs');
  const tags=['chain_link','railing','picket','wood'].map(fence_type=>({barrier:'fence',fence_type}));
  tags.push({barrier:'wall',wall:'noise_barrier',material:'wood'});
  const geometry=[{lat:50.03,lon:15.76},{lat:50.0301,lon:15.76}];
  const elements=tags.map((tags,id)=>({type:'way',id,geometry,tags}));
  const {barriers}=extractTile({owned:true,elements},0,0);
  assert.deepEqual(barriers.map(b=>b.panel),['wire','bars','pickets','boards',undefined]);
  assert.equal(barriers.at(-1).k,'noise');
  assert.equal(barriers[1].se,1);
  assert.equal(fencePanel(barriers[1]).band,1);
});

test('only mapped fence panels are pierced, even on old unclassified tiles',()=>{
  const f={k:'fence',p:[[-325,419],[0,0]]};
  for (const k of ['wall','noise','retaining','guard','citywall']) assert.equal(fencePanel({...f,k,se:1}),null);
  assert.equal(fencePanel({...f,_rim:1}),null);
  assert.equal(fencePanel({...f,se:1}).band,0);
  assert.equal(fencePanel({...f,panel:'boards'}).band,3);
  assert.equal(fencePanel(f),fencePanel(JSON.parse(JSON.stringify(f))));
  assert.ok(fencePanel(f).band<3);
});

test('sloped fence panels keep one style per triangle after the chunk codec and WebGPU upload',()=>{
  const barriers=['wire','bars','pickets','boards'].map((panel,i)=>({
    _home:'0,0',_id:i+1,k:'fence',panel,p:[[15,12+i*9],[63,12+i*9]]
  }));
  const cell={barriers,roads:[],buildings:[],trees:[],green:[],furniture:[],rails:[],water:[],
    paved:[],signs:[],crossings:[],calming:[],power:[]};
  const city={chunkIndex:new Map([['0,0',cell]]),tile:4800,pois:[]};
  const mats=makeMaterials();
  mats.facades=false;
  mats.ortho=null;
  mats.terrain={res:20,missed:false,ready:()=>true,heightAt:x=>221+x*.09};
  const group=buildChunkMeshes(city,0,0,mats,'full');
  const roundTrip=decode(encode(group,mats),mats);
  for(const root of [group,roundTrip]){
    const styles=new Set();
    root.traverse(m=>{
      const a=m.geometry?.attributes;
      if(!a?.surf || !a.uv) return;
      const v=packVertices(a);
      const ix=m.geometry.index;
      const at=i=>12*(ix ? ix.getX(i) : i);
      for(let i=0;i<(ix?.count ?? a.position.count);i+=3){
        const k=at(i);
        if(v[k+3]!==7 || v[k+7]<.55) continue;
        const band=Math.floor(v[k+6]*4);
        styles.add(band);
        const ys=[];
        for(let j=0;j<3;j++){
          const p=at(i+j);
          assert.equal(Math.floor(v[p+6]*4),band);
          assert.ok(Math.abs(v[p+6]-v[k+6])<.032);
          ys.push(v[p+7]);
        }
        assert.ok(Math.min(...ys)<.61 && Math.max(...ys)>.99);
      }
    });
    assert.deepEqual([...styles].sort(),[0,1,2,3]);
  }
});

test('one wrapped root field tracks the moving grass rings independently and uploads only on change',t=>{
  publishRoots(null);
  t.after(()=>publishRoots(null));
  const n=ROOT_SPAN/2,size=n+2;
  const calls=[];
  const tex={device:{queue:{writeTexture(...args){calls.push(args);}}},terrain:{},bedLayer:14};
  const out=new Float32Array(8),eye={x:-45,z:19};
  const plant=(name,x,z)=>{
    const array=new Float32Array(16);
    array[12]=x;array[14]=z;
    publishRoots({name,full:1,mesh:{instanceMatrix:{array}}},x,z);
  };
  uploadRoots(tex);
  assert.equal(calls.length,0);
  plant('dense',-1,-1);
  uploadRoots(tex);
  uploadRoots(tex);
  assert.equal(calls.length,1);
  const [dst,pixels,row,extent]=calls[0];
  assert.equal(dst.texture,tex.terrain);
  assert.deepEqual(dst.origin,[0,0,13]);
  assert.equal(row.bytesPerRow,4*size);
  assert.deepEqual(extent,[size,size]);
  assert.equal(pixels[0],15);
  plant('tuft',0,0);
  packRoots(out,0,eye);
  assert.deepEqual([...out],[44,-20,1,0,45,-19,1,0]);
  uploadRoots(tex);
  assert.equal(calls.length,2);
  assert.equal(calls[1][1],pixels);
  const raw=grassBedUniforms.uRootDensity.value.image.data;
  for(const x of [0,1,n,n+1]) for(const y of [0,1,n,n+1]){
    const j=2*(((y+n-1)%n)*n+(x+n-1)%n);
    const k=4*(y*size+x);
    assert.deepEqual([...pixels.slice(k,k+2)],[raw[j],raw[j+1]]);
  }
  publishRoots(null);
  packRoots(out,0,eye);
  assert.ok(out.every(v=>v===0));
});
