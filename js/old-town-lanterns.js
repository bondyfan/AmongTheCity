import * as THREE from 'three';
import { Kit, K, LandmarkSink } from './landmarkskit.js';
import { Frame } from './landmarksframe.js';
import { landmarkMaterial } from './landmarksmat.js';

// Cast iron and bevelled glass on the mapped park lanterns. Use the live
// registry for both position and lifetime so fallen poles lose their heads.
export function lanterns(scene,pools){
  let keys='', version=-1, mesh;
  function clear(){if(mesh){mesh.removeFromParent();mesh.geometry.dispose();mesh=null;}}
  return {
    update(night,blend) {
      if(mesh)mesh.visible=blend>.04;
      const m=pools.glows.instanceMatrix;
      if(version===m.version)return;
      version=m.version;
      const heads=[];
      for(let i=0;i<pools.glows.count;i++){
        const x=m.array[i*16+12],z=m.array[i*16+14],y=m.array[i*16+13];
        if(Math.hypot(x+95620,z+6180)<105 && y>194 && y<199)heads.push([x,y,z]);
      }
      const signature=heads.join('/');
      if(signature===keys)return;
      keys=signature;
      clear();
      if(!heads.length)return;
      const sink=new LandmarkSink(),k=new Kit(sink,0);
      k.floodFn=()=>.38;
      for(const [x,y,z] of heads){
        const F=new Frame(k,x,z,.673,.74,y);
        k.set(0x302a22,K.metal);
        k.lathe(x,z,[[.25,y-4.1],[.21,y-3.45],[.14,y-3.17],[.09,y-2.96],[.07,y-.62],[.15,y-.45]],8);
        for(const s of [-1,1]){
          F.slab([[0,-.96],[s*.69,-.27],[s*.69,-.1],[0,-.29]],-.054,.054);
          F.slab([[0,-.41],[s*.72,-.23],[s*.72,-.08],[0,-.25]],-.08,.08);
        }
        for(const s of [-1,0,1]){
          const [a,b]=F.xz(.65*s,0),h=y+(s?.09:.47);
          k.set(0x362b20,K.metal);
          k.lathe(a,b,[[.08,h-.49],[.14,h-.31],[.22,h-.275]],6);
          k.lathe(a,b,[[.28,h+.24],[.24,h+.32],[.062,h+.47],[0,h+.64]],6);
          k.set(0xffda73,K.metal); k.gl=6;
          k.lathe(a,b,[[.13,h-.28],[.22,h+.24]],6);
        }
      }
      mesh=new THREE.Mesh(sink.geo(),landmarkMaterial());
      mesh.name='Staré Město / lucerny';
      scene.add(mesh);
    },
    dispose:clear,
  };
}
