import * as THREE from 'three';
import { Kit, zinc, iron, white } from './kit.js';
import { CAPE_PADS, HANGARS } from './site.js';

// Use the long straight on OSM way 1221894154 as the chainage baseline.
// Destinations and shoulder furniture are authored for the game.
function causeway(k) {
  for(const s of [-1,1]) {
    const facing=s===1?0:Math.PI;
    for(const [d,label] of [[155,'35'],[201,s===1?'LC-39A  ↑':'VAB  ↑'],
      [920,s===1?'KENNEDY SPACE CENTER':'SATURN CAUSEWAY'],[1470,'35']]) {
      const z=s*(980-d), x=s*(label==='35'?5.25:6.5);
      const limit=label==='35', w=limit?1.12:4.7, h=limit?1.55:1.13;
      k.box(x,.65,z-.16*s,.13,3.8,.14,zinc);
      k.box(x,2.38,z,w,h,.1,iron);
      k.sign(x,2.38,z+.078*s,w,h,limit?['SPEED','LIMIT',label]:label,
        limit?white:0x036449,limit?0x141519:white,facing);
    }
    for(let d=-920;d<940;d+=46) {
      k.box(4.5*s,-.62,d,.1,3.1,.11,white);
      k.lamp(4.5*s,.83,d,.12,.17,.13,0xffe6aa);
    }
  }
}

export function installTransport(scene,terrain) {
  const axis=new THREE.Group(), k=new Kit(axis);
  const a=-1.1573172;
  axis.name='cape-saturn';
  axis.position.set(-3108.6-980*Math.sin(a),0,-190620.5-980*Math.cos(a));
  axis.rotation.y=a;
  causeway(k);
  k.finish();
  scene.add(axis);
  // Set posts on the streamed road grade, including small cuts and fills.
  const matrix=new THREE.Matrix4();
  const labels=axis.children.at(-1).geometry.attributes.position;
  function seatSigns() {
    const c=Math.cos(a),s=Math.sin(a);
    function grade(x,z) {
      return terrain.heightAt(axis.position.x+x*c+z*s,axis.position.z+z*c-x*s);
    }
    for(const m of axis.children.slice(0,-1)) {
      for(let i=0;i<m.count;i++) {
        m.getMatrixAt(i,matrix);
        const e=matrix.elements;
        e[13]+=grade(e[12],e[14]);
        m.setMatrixAt(i,matrix);
      }
      m.instanceMatrix.needsUpdate=true;
      m.computeBoundingSphere();
    }
    for(let i=0;i<labels.count;i+=4) {
      const y=grade((labels.getX(i)+labels.getX(i+1))/2,labels.getZ(i));
      for(let j=i;j<i+4;j++) labels.setY(j,labels.getY(j)+y);
    }
    labels.needsUpdate=true;
  }
  let seated=false;
  axis.visible=false;
  const lines=CAPE_PADS.map(p=>({p,group:new THREE.Group()}));
  return pos=>{
    const nearby=Math.hypot(pos.x-axis.position.x,pos.z-axis.position.z)<1600;
    if(nearby && !seated && terrain.ready(axis.position.x,axis.position.z)) {
      seatSigns();
      seated=true;
    }
    axis.visible=nearby && seated;
    for(const {p,group} of lines) {
      group.visible=Math.hypot(pos.x-p.x,pos.z-p.z)<1400;
      if(!group.visible || group.parent || !terrain.ready(p.x,p.z)) continue;
      const heavy=p.id==='lc39a', h=HANGARS[heavy?0:1];
      // The tracks share the transporter grade instead of cutting through
      // the launch mound with a railway's slope limit.
      const rail=new Kit(group), end=h.z-h.length/2-p.z;
      group.position.set(p.x,0,p.z);
      group.name='cape-rails-'+p.id;
      for(const s of [-1,1]) {
        let last;
        for(let i=0;i<=64;i++) {
          const u=i/64, z=102+(end-102)*u;
          const x=s*(heavy?12.2:3)+(h.x-p.x-Math.sin(h.heading)*h.length/2)*u;
          const y=terrain.heightAt(p.x+x,p.z+z);
          if(last) {
            rail.beam(last.x,last.y-.27,last.z,x,y-.27,z,.81,0x939594);
            rail.beam(last.x,last.y+.19,last.z,x,y+.19,z,.18,iron);
          }
          last={x,y,z};
        }
      }
      rail.finish();
      scene.add(group);
    }
  };
}
