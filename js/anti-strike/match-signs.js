import * as T from 'three';

// Static stage fittings share one geometry. Moving shutters and lit signs
// stay independent of the batch.
export function fittings(parent) {
  const root=new T.Group(),instances=[],lit=[],matrix=new T.Object3D();
  const geometry=new T.BoxGeometry();
  parent.add(root);
  function box(color,x,y,z,w,h,d,ry=0,light=false) {
    matrix.position.set(x,y,z);
    matrix.scale.set(w,h,d);
    matrix.rotation.y=ry;
    matrix.updateMatrix();
    (light?lit:instances).push([matrix.matrix.clone(),new T.Color(color)]);
  }
  function finish() {
    for (const batch of [instances,lit]) {
      if (!batch.length) continue;
      const material=batch===lit ? new T.MeshBasicMaterial() : new T.MeshStandardMaterial({roughness:.66});
      const mesh=new T.InstancedMesh(geometry,material,batch.length);
      batch.forEach(([m,color],i)=>{ mesh.setMatrixAt(i,m);mesh.setColorAt(i,color); });
      mesh.receiveShadow=true;
      root.add(mesh);
      batch.length=0;
    }
  }
  const panel=(r,color)=>box(color,r.x,r.h/2,r.z,r.w,r.h,r.d);
  function sign(title,color,background,x,y,z,w,h,angle,sub='',flat=false) {
    const canvas=document.createElement('canvas');
    canvas.width=768;canvas.height=Math.round(768*h/w);
    const c=canvas.getContext('2d'),height=canvas.height;
    c.fillStyle=background;c.fillRect(0,0,768,height);
    c.fillStyle=color;c.textAlign='center';c.textBaseline='middle';
    c.font='900 '+Math.floor(height*(sub?.5:.66))+'px system-ui';
    c.fillText(title,384,height*(sub?.35:.47),700);
    if(sub) {
      c.font='750 '+Math.floor(height*.23)+'px system-ui';
      c.fillText(sub,384,height*.77,680);
    }
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
    const mesh=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map}));
    mesh.position.set(x,y,z);mesh.rotation.set(flat?-Math.PI/2:0,angle,0,'YXZ');
    root.add(mesh);
    return mesh;
  }
  function dispose() {
    root.removeFromParent();
    const materials=new Set(),geometries=new Set([geometry]);
    root.traverse(m=>{
      if(m.isInstancedMesh)m.dispose();
      if(m.isMesh){materials.add(m.material);geometries.add(m.geometry);}
    });
    for(const m of materials){m.map?.dispose();m.dispose();}
    for(const g of geometries)g.dispose();
  }
  return {root,box,panel,sign,finish,dispose};
}
export function shutter(parent,r,color,text) {
  const kit=fittings(parent),along=r.w>r.d;
  kit.panel(r,0x243945);
  for(let n=0;n<12;n++){
    kit.box(0x415766,r.x,(n+.5)*r.h/12,r.z,along?r.w:r.w+.03,.045,along?r.d+.03:r.d);
  }
  for(const s of [-1,1]){
    const x=r.x+(along?0:s*(r.w/2+.028)), z=r.z+(along?s*(r.d/2+.028):0);
    const angle=along?(s<0?Math.PI:0):s*Math.PI/2;
    kit.sign(text,'#ebfafb','#112731',x,1.66,z,2.7,.58,angle);
    for(const y of [.29,1.23,2.1])kit.box(color,x,y,z,along?r.w:.02,.056,along?.02:r.d,0,true);
  }
  kit.finish();
  return kit;
}
