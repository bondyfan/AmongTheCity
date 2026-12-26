import * as T from 'three';

export function batch(scene,geometry,material,name,shadow=false) {
  const mesh=new T.InstancedMesh(geometry,material,64);
  mesh.name='forest-'+name;
  mesh.castShadow=shadow;
  mesh.receiveShadow=true;
  mesh.count=0;
  mesh.visible=false;
  scene.add(mesh);
  return mesh;
}

export function instance(mesh,m,tint) {
  const i=mesh.count;
  if (i===mesh.instanceMatrix.count) {
    // Replace GPU buffers only when the high-water mark grows. No hard
    // cap that could drop a boulder but keep its collider in a dense wood.
    mesh.dispose();
    const transform=new T.InstancedBufferAttribute(new Float32Array(i*32),16);
    transform.array.set(mesh.instanceMatrix.array);
    mesh.instanceMatrix=transform;
    if (mesh.instanceColor) {
      const col=new T.InstancedBufferAttribute(new Float32Array(i*6),3);
      col.array.set(mesh.instanceColor.array);
      mesh.instanceColor=col;
    }
  }
  mesh.setMatrixAt(i,m);
  if (tint) mesh.setColorAt(i,tint);
  mesh.count++;
}

export function upload(mesh) {
  mesh.visible=mesh.count>0;
  if (!mesh.visible) return;
  for (const data of [mesh.instanceMatrix,mesh.instanceColor]) {
    if (!data) continue;
    data.clearUpdateRanges();
    data.addUpdateRange(0,mesh.count*data.itemSize);
    data.needsUpdate=true;
  }
  mesh.computeBoundingSphere();
}
