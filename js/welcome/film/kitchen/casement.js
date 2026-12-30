import { Matrix4, Vector3 } from 'three';
import { lowBack, sillEdge } from './guard.js';

const kitchens = new WeakMap();
export const kitchenWindow = ctx => kitchens.get(ctx);

// The stove is in the positive-X bay. Hinge the leaf on that side so the
// camera can leave towards negative X without crossing the open glass.
export function registerWindow(ctx,flat,stage,seal,art,tracking=false) {
  let pane, sash, edge, back, closed=false;
  const check=new Matrix4();
  function restore() {
    if (!pane) return;
    edge?.restore();
    back?.restore();
    edge=back=null;
    const {mesh,i,before,after}=pane;
    if (i<mesh.count) mesh.getMatrixAt(i,check);
    // A rebuild or damage can replace the instance under this index.
    if (i<mesh.count && check.equals(after)) {
      mesh.setMatrixAt(i,before);
      mesh.instanceMatrix.needsUpdate=true;
    }
    pane=null;
    sash.visible=false;
    seal.visible=false;
  }
  function open() {
    if (closed || !flat.show() || !flat.unit) return;
    const mesh=flat.glass;
    if (pane && pane.mesh===mesh && pane.i<mesh.count) {
      mesh.getMatrixAt(pane.i,check);
      if (pane.after.equals(check) && (!edge || edge.current()) && (!back || back.current())) return pane;
    }
    restore();
    if (!mesh) return;
    const bay=flat.unit.windows.at(-1);
    if (!bay) return;
    const {left,right,base,top,reach}=bay;
    const x=(left+right)*.5, y=(base+top)*.5, w=right-left, h=top-base;
    const inverse=stage.matrix.clone().invert();
    const local=new Vector3();
    const before=new Matrix4();
    for (let i=0;i<mesh.count;i++) {
      mesh.getMatrixAt(i,before);
      local.setFromMatrixPosition(before).applyMatrix4(inverse);
      if (Math.abs(local.x-x)>.05 || Math.abs(local.y-y)>.05 ||
          Math.abs(local.z+flat.unit.depth+reach)>.5) continue;
      const z=local.z, turn=-1.49;
      const pivot=stage.matrix.clone().multiply(new Matrix4().makeTranslation(right,y,z));
      const after=pivot.clone().multiply(new Matrix4().makeRotationY(turn))
        .multiply(pivot.invert()).multiply(before);
      sash ??= art.batch(stage,'Open sash',({box,can,tube,dot})=>{
        for (const edge of [0,-w]) {
          box(0xeaddc5,[edge,0,0],[.068,h,.08]);
          box(0x9d8b72,[edge,0,.041],[.029,h,.007]);
          box(0x514b44,[edge===0?-.036:-w+.036,0,.03],[.008,h,.012]);
        }
        for (const s of [-1,1]) {
          box(0xfaf0d8,[-w/2,s*h/2,0],[w,.068,.08]);
          can(0x917456,[.025,s*h*.355,.035],.014,.116,undefined,.62);
          dot(0xd4ad6b,[-w,s*.045,.056],[.007,.007,.004]);
        }
        box(0xfaf0d8,[-w/2,h*.2,0],[w,.04,.063]);
        box(0x725336,[-w,0,.05],[.039,.13,.012]);
        tube(0xd4ad6b,[[-w,0,.053],[-w,0,.092],[-w+.029,0,.104],[-w+.12,0,.097]],.013,9);
      });
      sash.position.set(right,y,z);
      sash.rotation.y=turn;
      sash.visible=true;
      mesh.setMatrixAt(i,after);
      mesh.getMatrixAt(i,after); // Instance buffers round to Float32.
      mesh.instanceMatrix.needsUpdate=true;
      pane={mesh,i,before,after,x,y,z,w,h};
      edge=sillEdge(flat.model,stage,{left,right,base,z});
      if(tracking) back=lowBack(flat.model,stage,flat.unit);
      return pane;
    }
  }
  const access={open,stage,seal,restore};
  kitchens.set(ctx,access);
  return ()=>{
    closed=true;
    restore();
    if (kitchens.get(ctx)===access) kitchens.delete(ctx);
  };
}
