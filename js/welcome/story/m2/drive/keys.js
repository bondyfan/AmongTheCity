import { BoxGeometry, CanvasTexture, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PlaneGeometry, SRGBColorSpace, TorusGeometry, Vector3 } from 'three';

// Hang the ring from the upper edge of the left front tyre. The insert
// shot looks at the same physical tag the player can find on foot.
export function keyring(car,number,axle) {
  const root=new Group(), owned=[];
  root.name='Klíče '+number;
  root.position.set(-car.wid*.5-.035,.605,-axle);
  root.rotation.y=-Math.PI/2;
  car.mesh.add(root);
  const keep=obj=>{owned.push(obj);return obj;};
  function part(geometry,material,x,y,z,angle=0) {
    const obj=new Mesh(keep(geometry),material);
    obj.position.set(x,y,z);
    obj.rotation.z=angle;
    root.add(obj);
  }
  const steel=keep(new MeshStandardMaterial({color:0xc2c8ce,roughness:.27,metalness:.65}));
  const rubber=keep(new MeshStandardMaterial({color:0x202427,roughness:.75}));
  const ochre=keep(new MeshStandardMaterial({color:0xdc950a}));
  part(new BoxGeometry(.018,.012,.095),steel,0,.022,-.042);
  part(new TorusGeometry(.032,.0037,8,36),steel,0,0,.004);
  part(new BoxGeometry(.038,.062,.015),rubber,-.035,-.054,.008,-.46);
  part(new BoxGeometry(.013,.052,.006),steel,-.059,-.103,.008,-.46);
  for (const i of [0,1,3]) part(new BoxGeometry(.01,.005,.006),steel,-.073+i*.004,-.12+i*.008,.008,-.46);
  const canvas=document.createElement('canvas');
  canvas.width=512;
  canvas.height=320;
  const g=canvas.getContext('2d');
  g.fillStyle='#ffcb1b';
  g.fillRect(0,0,512,320);
  g.fillStyle='#1f2020';
  g.fillRect(13,13,486,15);
  g.beginPath();
  g.arc(45,50,12,0,Math.PI*2);
  g.fill();
  g.textAlign='center';
  g.font='900 244px sans-serif';
  g.fillText(number,256,237);
  for (let k=0;k<76;k++) g.fillRect(30+6*k,265,1+(k*7%5),29);
  const map=keep(new CanvasTexture(canvas));
  map.colorSpace=SRGBColorSpace;
  part(new BoxGeometry(.164,.103,.011),ochre,.076,-.073,.016,.105);
  part(new PlaneGeometry(.161,.1),keep(new MeshBasicMaterial({map})),.076,-.073,.022,.105);
  const eye=new Vector3(), focus=new Vector3();
  let lens;
  return {
    closeup(camera,t) {
      // The usual chase lens clips the first half metre, including the
      // entire key ring and part of the near wheel in this shot.
      lens??={camera,near:camera.near};
      if (camera.near!==.035) {
        camera.near=.035;
        camera.updateProjectionMatrix();
      }
      const z=.39-.065*Math.min(1,t/2.5);
      root.localToWorld(eye.set(-.032,.04,z));
      root.localToWorld(focus.set(.042,-.059,.013));
      camera.position.copy(eye);
      camera.lookAt(focus);
      camera.updateMatrixWorld(true);
    },
    dispose() {
      if (lens && lens.camera.near===.035) {
        lens.camera.near=lens.near;
        lens.camera.updateProjectionMatrix();
      }
      lens=null;
      root.removeFromParent();
      for (const item of owned) item.dispose();
      owned.length=0;
    },
  };
}
