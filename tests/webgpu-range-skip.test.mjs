import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { Box3, Vector3, PerspectiveCamera, Frustum } from '../libs/three.module.js';
register(new URL('./three-alias.mjs',import.meta.url));
const { visibleRanges }=await import('../js/webgpu/visible-ranges.js');

// Reference scan visits every block and merges gaps of up to two blocks.
function reference({boxes,start,step,size},visible) {
  const result=[];
  boxes.forEach((box,i)=>{
    if(!visible(box)) return;
    const from=start+i*step;
    if(!result.length || from>result.at(-1)+step*2) result.push(from,0);
    result[result.length-1]=Math.min(start+size,from+step);
  });
  return result;
}

test('all short visibility patterns preserve the exact merged draw, including partial ends',()=>{
  const ranges=[];
  for(let n=0;n<=13;n++) {
    const boxes=Array.from({length:n},(_,i)=>1<<i);
    const blocks={start:15,step:288,size:Math.max(0,n*288-9),boxes};
    for(let mask=0;mask<1<<n;mask++) {
      let seen=0;
      const frustum={intersectsBox(bit){
        assert.equal(seen&bit,0);
        seen|=bit;
        return !!(mask&bit);
      }};
      const length=visibleRanges(blocks,frustum,null,ranges);
      assert.deepEqual(ranges.slice(0,length),reference(blocks,bit=>mask&bit));
    }
  }
});

test('a long visible instance run checks only the anchors of each merged gap',()=>{
  const blocks={start:0,step:6,size:601,boxes:Array(101).fill({})};
  let visits=0;
  const ranges=[];
  const length=visibleRanges(blocks,{intersectsBox(){visits++;return true;}},null,ranges);
  assert.equal(length,2);
  assert.deepEqual(ranges,[0,601]);
  assert.equal(visits,35);
});

test('reflected views keep the glass plane, grazing boxes and both signs of its normal',()=>{
  const camera=new PerspectiveCamera(65,1.8,.1,1200);
  const frustum=new Frustum().setFromProjectionMatrix(camera.projectionMatrix);
  const boxes=Array.from({length:177},(_,i)=>{
    const x=(i%19)-9,z=-(i%13);
    return new Box3(new Vector3(x,-1,z-1),new Vector3(x+1,1,z));
  });
  const blocks={boxes,start:0,step:1,size:boxes.length};
  const ranges=new Uint32Array(boxes.length*2);
  for(const x of [-1,0,1]) for(const z of [-1,0,1]) for(const offset of [-5,0,5]) {
    const mirror={normal:new Vector3(x,0,z),offset};
    const length=visibleRanges(blocks,frustum,mirror,ranges);
    const expected=reference(blocks,b=>x*(x>0?b.max.x:b.min.x)+z*(z>0?b.max.z:b.min.z)+offset>=0 &&
      frustum.intersectsBox(b));
    assert.deepEqual(Array.from(ranges.subarray(0,length)),expected);
  }
});
