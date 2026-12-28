import { BufferGeometry, Float32BufferAttribute, Matrix4, SkinnedMesh, Vector3 } from 'three';

// A grazing reflection on the same posed skin. The renderer resolves the
// resident just before its children, so the palette is current even while
// turning the head. Neither the atlas nor the shared avatar is changed.
export function rim(art,stage,unit) {
  const skins=[];
  for(const name of ['gran','boy','girl']) {
    const group=stage.getObjectByName(name);
    group.traverse(o=>{
      if(o.isSkinnedMesh && o.visible && o.bindMode==='detached' &&
         o.geometry.attributes.skinWeight && o.geometry.attributes.normal) skins.push(o);
    });
  }
  const lamp=new Vector3(unit.span/2-2.14,2.4,-.28);
  const inverse=new Matrix4(), light=new Vector3(), eye=new Vector3();
  const layers=[];
  for(const body of skins) {
    const source=body.geometry, {normal,skinIndex,skinWeight}=source.attributes;
    if(normal.count>65000) continue;
    const geometry=new BufferGeometry();
    for(const key of ['position','normal','skinIndex','skinWeight'])
      geometry.setAttribute(key,source.attributes[key]);
    geometry.setIndex(source.index);
    const color=new Float32BufferAttribute(new Float32Array(4*normal.count),4);
    geometry.setAttribute('color',color);
    const material=art.paint({transparent:true,vertexColors:true,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
    const reflection=new SkinnedMesh(geometry,material);
    reflection.name='Kitchen rim';
    reflection.bindMode='detached';
    reflection.bind(body.skeleton,body.bindMatrix);
    reflection.boundingSphere=body.boundingSphere?.clone() ?? null;
    reflection.renderOrder=2;
    body.add(reflection);
    layers.push(reflection);
    // Transform the two directions once per joint instead of transforming
    // every vertex twice. The bound skeleton has only rigid joint rotations.
    const axes=new Float32Array(6*body.skeleton.bones.length);
    reflection.onBeforeRender=(_renderer,_scene,camera)=>{
      inverse.copy(body.matrixWorld).invert();
      light.copy(lamp).applyMatrix4(stage.matrixWorld).applyMatrix4(inverse);
      light.y-=1.12;
      light.normalize();
      eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse);
      eye.y-=1.12;
      eye.normalize();
      const bones=body.skeleton.boneMatrices;
      for(let j=0,k=0;j<bones.length;j+=16,k+=6) {
        for(let i=0;i<3;i++) {
          const m=j+4*i;
          axes[k+i]=bones[m]*light.x+bones[m+1]*light.y+bones[m+2]*light.z;
          axes[k+3+i]=bones[m]*eye.x+bones[m+1]*eye.y+bones[m+2]*eye.z;
        }
      }
      const rgba=color.array;
      for(let i=0;i<normal.count;i++) {
        const x=normal.getX(i), y=normal.getY(i), z=normal.getZ(i);
        let sun=0, facing=0;
        for(let j=0;j<4;j++) {
          const w=skinWeight.getComponent(i,j);
          if(!w) continue;
          const k=6*skinIndex.getComponent(i,j);
          sun+=w*(x*axes[k]+y*axes[k+1]+z*axes[k+2]);
          facing+=w*(x*axes[k+3]+y*axes[k+4]+z*axes[k+5]);
        }
        const glancing=Math.max(0,1-Math.abs(facing));
        const warm=Math.max(0,sun-.065);
        const intensity=glancing**3*(.09+warm*.84);
        rgba[4*i]=warm>.05?1:.45;
        rgba[4*i+1]=warm>.05 ? .63 : .73;
        rgba[4*i+2]=warm>.05 ? .285 : 1;
        rgba[4*i+3]=intensity;
      }
      color.needsUpdate=true;
    };
  }
  return ()=>{
    for(const layer of layers) {
      layer.removeFromParent();
      layer.geometry.dispose();
    }
  };
}
