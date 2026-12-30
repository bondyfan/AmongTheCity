import { Matrix4, Vector3 } from 'three';

// Only change a render instance. A rebuild may reuse a slot for another
// piece, so restore the original only if our Float32 edit is still there.
function dress(mesh,i,before,y,height,valid) {
  const check=new Matrix4(), after=before.clone();
  after.elements[5]=height;
  after.elements[13]=y;
  mesh.setMatrixAt(i,after);
  mesh.getMatrixAt(i,after);
  mesh.instanceMatrix.needsUpdate=true;
  function current() {
    if(i>=mesh.count || !valid()) return false;
    mesh.getMatrixAt(i,check);
    return check.equals(after);
  }
  return {current, restore(){
    if(!current()) return;
    mesh.setMatrixAt(i,before);
    mesh.instanceMatrix.needsUpdate=true;
  }};
}

// This tall bay has a solid French balcony panel in front of the glass.
// Keep its metal edge just below the sill while the sash is open.
export function sillEdge(model,stage,bay) {
  const mesh=model?._solid ?? model?._shell;
  if(!mesh) return;
  const inverse=stage.matrix.clone().invert();
  const local=new Vector3();
  const centre=(bay.left+bay.right)/2;
  const rail=model.pieces.find(p=>{
    if(!p.french || p.dead) return false;
    local.set(p.x,p.y,p.z).applyMatrix4(inverse);
    return Math.abs(local.x-centre)<.05 && Math.abs(local.y-p.hy-bay.base)<.08 &&
      Math.abs(local.z-bay.z)<.4;
  });
  if(!rail) return;
  const before=new Matrix4();
  for(let i=0;i<mesh.count;i++) {
    mesh.getMatrixAt(i,before);
    const e=before.elements;
    if(Math.abs(e[12]-rail.x)>.001 || Math.abs(e[13]-rail.y)>.001 ||
       Math.abs(e[14]-rail.z)>.001 || Math.abs(e[5]-rail.hy*2)>.001) continue;
    return dress(mesh,i,before,stage.position.y+bay.base-.024,.036,
      ()=>!rail.dead && (model._solid ?? model._shell)===mesh);
  }
}

// The low table is on the other side of the sofa. Give that one sofa a
// low back for the exterior tracking shot so both bowls clear the cushions.
export function lowBack(model,stage,unit) {
  const mesh=model?.house?.fixed?.meshes.fabric;
  if(!mesh) return;
  const inverse=stage.matrix.clone().invert(), before=new Matrix4();
  const r=unit.span/2, width=Math.min(2.32,r-1), x=r-width/2-.45;
  const local=new Vector3();
  for(let i=0;i<mesh.count;i++) {
    mesh.getMatrixAt(i,before);
    local.setFromMatrixPosition(before).applyMatrix4(inverse);
    if(Math.abs(local.x-x)>.01 || Math.abs(local.z+unit.depth-.34)>.01 ||
       Math.abs(local.y-.63)>.01 || Math.abs(before.elements[5]-.66)>.01) continue;
    return dress(mesh,i,before,stage.position.y+.49,.38,
      ()=>model.house?.fixed?.meshes.fabric===mesh);
  }
}
