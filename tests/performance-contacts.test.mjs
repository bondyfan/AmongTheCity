import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { groundRay } = await import('../js/shot-ground.js');
const { moveEscalators } = await import('../js/palac/escalators.js');
const { H, flights, rise } = await import('../js/palac/plan.js');

test('moving treads retain the exact transform and colour of every full matrix update', () => {
  const count = flights.filter(f=>!f.stairs).length * 160;
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), count);
  const mat = new T.Matrix4(), col = new T.Color();
  const expected = new Float32Array(count*16), colors = new Float32Array(count*3);
  for (const phase of [0,.5,.9999,.001]) {
    let i = 0;
    for (const f of flights) if (!f.stairs) {
      const len = f.len/40;
      for (const dir of [-1,1]) for (let j=0;j<40;j++) {
        const a=(j+(dir>0?phase:1-phase))*len,off=dir*f.r/2;
        const x=f.u+f.du*a+off*f.dv,z=f.v+f.dv*a-off*f.du,h=H*f.level+rise(f,a);
        for (const trim of [false,true]) {
          const l=trim ? .038 : len+.01, w=f.r-.15;
          mat.set(f.du*l,0,f.dv*w,0, 0,trim ? .02 : .23,0,0, -f.dv*l,0,f.du*w,0, 0,0,0,1);
          mat.setPosition(x-(trim?f.du*len*.44:0),h-(trim?0:.119),-z+(trim?f.dv*len*.44:0));
          mat.toArray(expected,i*16);
          col.setHex(trim?0xeabc4a:0x535f68).toArray(colors,i*3);
          i++;
        }
      }
    }
    moveEscalators(mesh,phase);
    assert.equal(mesh.count,count);
    assert.deepEqual(mesh.instanceMatrix.array,expected);
    assert.deepEqual(mesh.instanceColor.array,colors);
    assert.equal(mesh.instanceColor.version,1);
  }
});

test('foot rays skip distant triangles, retain edges and follow index and vertex changes', () => {
  const g=new T.BufferGeometry(), positions=[], indices=[];
  for(let i=0;i<80;i++){
    positions.push(i,0,0, i,0,1, i+1,0,0);
    indices.push(3*i,3*i+1,3*i+2);
  }
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setIndex(indices);
  const mesh=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide}));
  mesh.userData.localGeom=true;
  mesh.position.set(1,2,1);
  mesh.scale.setScalar(.5);
  const group=new T.Group();
  group.position.set(10,4,10);
  group.add(mesh);
  const world={built:new Map([['0,0',group]]),mats:{}};
  const down=new T.Vector3(0,-1,0);
  const probe=(x,z,max=1,d=down)=>groundRay(world,new T.Vector3(11+x*.5,7,11+z*.5),d,max);
  assert.equal(probe(63.25,.25).distance,1);
  assert.equal(probe(64,0).distance,1);
  assert.equal(probe(63.25,.25,.99),undefined);
  assert.equal(probe(63.75,.75),undefined);
  assert.ok(probe(62.25,.25,2,new T.Vector3(.5,-1,0).normalize()));
  const p=g.attributes.position;
  const read=p.getX.bind(p);
  let calls=0;
  p.getX=i=>{calls++;return read(i);};
  assert.equal(probe(63.25,.25).distance,1);
  assert.equal(calls,3);
  for(let i=189;i<192;i++)p.setY(i,1);
  p.needsUpdate=true;
  assert.equal(probe(63.25,.25).distance,.5);
  g.setIndex([0,1,2]);
  assert.equal(probe(63.25,.25),undefined);
  g.index.set([189,190,191]);g.index.needsUpdate=true;
  assert.equal(probe(63.25,.25).distance,.5);
});
