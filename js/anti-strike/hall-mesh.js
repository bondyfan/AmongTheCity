import * as T from 'three';
import { FRONT, HALL, MACHINES, RAMP_GRADE } from './hall-site.js';

const dark=0x101d26, petrol=0x152d37, shell=0x29414a, slate=0x3c5962, stone=0x79878a;
const cyan=0x54f7eb, orange=0xff723d, white=0xe7fff9;
const PI=Math.PI;

function boxes(parent,material) {
  const transforms=[],colors=[];
  const tmp=new T.Object3D();
  function add(color,x,y,z,w,h,d,rz=0,rx=0,ry=0) {
    tmp.position.set(x,y,z);
    tmp.rotation.set(rx,ry,rz);
    tmp.scale.set(w,h,d);
    tmp.updateMatrix();
    transforms.push(tmp.matrix.clone());
    colors.push(new T.Color(color));
  }
  add.finish=()=>{
    const mesh=new T.InstancedMesh(new T.BoxGeometry(),material,transforms.length);
    transforms.forEach((m,i)=>{ mesh.setMatrixAt(i,m); mesh.setColorAt(i,colors[i]); });
    mesh.receiveShadow=true;
    mesh.castShadow=!material.isMeshBasicMaterial;
    mesh.computeBoundingSphere();
    parent.add(mesh);
  };
  return add;
}

// Rounded stencil characters and an asymmetrical split chevron are shared
// by the roof fascia, the roadside pylons and the access scanner.
function signs(parent) {
  const cache=new Map();
  return (label,x,y,z,w,h,color='#e7fff9',ry=0)=>{
    const key=[label,color,Math.round(w/h*10)].join('/');
    let material=cache.get(key);
    if (!material) {
      const canvas=document.createElement('canvas');
      canvas.width=1024;
      canvas.height=Math.round(canvas.width*h/w);
      const c=canvas.getContext('2d'), H=canvas.height;
      c.fillStyle='#0c1921'; c.fillRect(0,0,1024,H);
      c.fillStyle='#55f6e8'; c.fillRect(0,H*.95,1024,H*.05);
      c.fillStyle='#ff723d';
      for (let i=0;i<2;i++) {
        const a=i*53+25;
        c.beginPath(); c.moveTo(a,H*.8); c.lineTo(a+44,H*.17);
        c.lineTo(a+79,H*.17); c.lineTo(a+35,H*.8); c.fill();
      }
      c.font='italic 1000 '+H*.72+'px system-ui, sans-serif';
      c.fillStyle=color;
      c.textBaseline='middle';
      c.textAlign='center';
      c.fillText(label,580,H*.46,840);
      const map=new T.CanvasTexture(canvas);
      map.colorSpace=T.SRGBColorSpace;
      map.anisotropy=4;
      material=new T.MeshBasicMaterial({map,toneMapped:false});
      cache.set(key,material);
    }
    const panel=new T.Mesh(new T.PlaneGeometry(w,h),material);
    panel.position.set(x,y,z);
    panel.rotation.y=ry;
    parent.add(panel);
  };
}

function shellGeometry(box,lit,sign) {
  // 320 x 260 m industrial shed. Sawtooth ribs and paired orange bands
  // keep it recognisable from the road and from the air.
  box(petrol,0,23.5,0,320,53,260);
  box(slate,0,49.6,0,321,.8,261);
  for (let side of [-1,1]) {
    const z=130*side;
    box(dark,0,29,z,320,12,.5);
    box(shell,0,8,z,320,20,.62);
    box(orange,0,41,z,320,1.4,.84);
    lit(cyan,0,23,z,320,.24,.89);
    for (let i=-15;i<=15;i++) {
      const x=i*10;
      const aboveLobby=side===1 && Math.abs(x)<14;
      box(i%2 ? slate : shell,x,aboveLobby ? 28.5 : 24,z,1.35,aboveLobby ? 41 : 50,1.52);
      if (Math.abs(i)>4) box(petrol,x+5,29,z,.77,15,1,-.72);
    }
    box(dark,160*side,29,0,.5,12,260);
    box(orange,160*side,41,0,.7,1.4,260);
    for (let i=-13;i<=13;i++) box(slate,160*side,24,i*10,1.5,50,1.1);
    sign('ANTI STRIKE',0,28.6,z+side,66,11,'#e7fff9',side<0 ? PI : 0);
    sign('ANTI STRIKE',161*side,28.6,0,66,11,'#e7fff9',side*PI/2);
    for (let i=0;i<5;i++) {
      const x=(52+i*20)*side;
      box(dark,x,4.4,z,14,9,1);
      box(stone,x,4.15,z,12,8.5,1.14);
      for (let f=0;f<6;f++) box(slate,x,.85+f*1.3,z,12,.08,1.22);
      lit(orange,x,9.3,z,8,.27,1.2);
    }
  }
  for (let i=-7;i<=7;i++) {
    box(shell,i*20,50,0,1.2,.72,260);
    for (let z of [-85,0,85]) {
      box(dark,i*20+7,50.2,z,7,.6,60);
      box(0x5e9198,i*20+7,50.5,z,6,.22,59);
    }
  }
  for (const s of [-1,1]) for (let i=0;i<3;i++)
    box(i===1 ? orange : stone,s*(19+i*4),10,130.56,2,23,.68,-.46*s);
}

function portal(group,box,lit,sign) {
  box(dark,0,7.77,138.3,28.8,.46,16.9);
  box(slate,0,-.37,138,28,.74,16);
  const drop=RAMP_GRADE*7.5;
  box(slate,0,-.385-drop,153.5,28,.77,15,0,RAMP_GRADE);
  // Fluted canopy, roof lettering, glass-like blue band and guides.
  box(dark,0,5.1,147.2,12,.44,5.8);
  lit(cyan,0,4.93,150.08,11.9,.09,.08);
  sign('ANTI STRIKE   /   VSTUP 01',0,5.48,150.14,9.3,1.08,'#e7fff9');
  box(petrol,0,6.28,145.82,28,2.9,.55);
  for (const s of [-1,1]) {
    box(0x274651,s*13.85,3.8,138,.3,7.6,16);
    box(0x24414d,s*8.6,2.4,145.86,10.8,4.8,.28);
    for (let i=0;i<5;i++) {
      box(dark,s*(3.28+2.6*i),2.5,145.88,.18,5,.44);
      box(dark,s*13.72,3.75,130+i*3.8,.23,7.5,.23);
    }
    lit(cyan,s*8.6,1.1,146.03,10.8,.085,.064);
    lit(cyan,s*13.62,1.1,138,.06,.085,15.8);
    for (let i=0;i<10;i++) box(shell,s*7,-.002,130.8+i*1.6,14,.01,.031);
    lit(cyan,s*2,.011,139.25,.066,.015,13.5);
    lit(cyan,s*2,.015-drop,153.5,.066,.015,15,0,RAMP_GRADE);
    for (let i=0;i<7;i++) {
      const z=154.6-i*3.3;
      lit(orange,s*.42,.02-RAMP_GRADE*Math.max(0,z-FRONT),z,.96,.012,.14,0,0,-s*.55);
    }
    for (let i=0;i<6;i++) box(dark,s*13.6,3.8,130.7+i*2.7,.24,7.6,.2);
    for (let i=0;i<5;i++) {
      box(slate,s*5.2,7.39,131.2+i*3.1,9.8,.3,.16);
      lit(white,s*5.2,7.2,131.2+i*3.1,8.4,.1,.09);
    }
  }
  // Inner door. These two dark leaves are the last thing visible in the
  // hall and the first thing visible on returning from the arena.
  box(dark,0,1.98,130.42,5.15,4,.28);
  for (const s of [-1,1]) {
    box(petrol,s*1.205,1.9,130.62,2.385,3.8,.18);
    lit(cyan,s*1.205,1.65,130.72,2.38,.105,.025);
    for (const y of [.61,3.24]) box(orange,s*1.2,y,130.74,.18,1.2,.05,-s*.54);
    lit(cyan,s*2.48,1.97,130.67,.07,3.94,.08);
  }
  sign('ANTI STRIKE • 01',0,4.45,130.7,5.4,.9,'#54f7eb');
  for (const [l,r] of MACHINES) {
    const x=(l+r)/2;
    box(dark,x,1.04,135.5,r-l,2.08,1);
    box(slate,x,.14,135.55,r-l+.08,.28,1.08);
    box(orange,x,1.82,136.02,r-l,.43,.06);
    box(petrol,x,1.06,136.02,1.4,.93,.12);
    sign('VSTUPENKY',x,1.81,136.07,1.52,.38);
    sign('E   /   KOUPIT',x,1.21,136.1,1.36,.42,'#54f7eb');
    lit(cyan,x,.78,136.14,.86,.036,.03);
    box(dark,x,.688,136.14,.84,.12,.19);
    sign('POKLADNA',x,2.74,135.62,3.6,.68,'#ffb48e');
    for (const s of [-1,1]) box(dark,x+s*1.45,5.22,135.51,.045,4.71,.045);
  }
  const moving=[];
  for (const s of [-1,1]) {
    const leaf=new T.Group();
    group.add(leaf);
    const panel=boxes(leaf,new T.MeshStandardMaterial({roughness:.31,metalness:.48}));
    panel(0x416473,0,2.39,0,3.18,4.78,.13);
    panel(orange,-s*1.53,2.39,.01,.09,4.78,.19);
    panel(cyan,0,1.12,0,3.2,.08,.19);
    panel.finish();
    moving.push({s,leaf});
  }
  return open=>{
    for (const {s,leaf} of moving) leaf.position.set(s*(1.6+open*3.22),0,146.18);
  };
}

function approach(box,lit,sign,terrain) {
  const ground=z=>terrain.heightAt(HALL.x,HALL.z+z)-HALL.y;
  // Short access lane follows the terrain at the junction with Polabská.
  for (let z=161;z<194;z++) {
    const y=ground(z), end=ground(z+1);
    box(shell,0,(y+end)*.5-.06,z+.5,16,.21,1.04,0,y-end);
    for (const s of [-1,1]) box(0xddd5bb,s*6,(y+end)*.5+.052,z+.5,.14,.012,1.04,0,y-end);
  }
  for (const s of [-1,1]) {
    for (let i=0;i<6;i++) {
      const z=151+i*6.6;
      box(petrol,s*8.5,.32,z,.3,1.56,.3);
      lit(cyan,s*8.5,1.1,z,.34,.23,.34);
    }
    box(dark,s*10,5.2,186,.58,12,.58);
    lit(orange,s*10,10.8,186,.68,.21,.68);
    for (const side of [-1,1]) {
      box(dark,s*10,7.12,186,.54,3.7,10);
      sign('ANTI STRIKE',s*10+side*.31,7.7,186,10,1.8,'#e7fff9',PI/2*side);
      sign(side===1 ? 'VJEZD   ›' : '‹   VJEZD',s*10+side*.31,6.1,186,8,1.25,'#54f7eb',PI/2*side);
    }
  }
}

export function buildHall(scene,terrain) {
  const group=new T.Group();
  group.name='Anti Strike';
  group.position.set(HALL.x,HALL.y,HALL.z);
  const box=boxes(group,new T.MeshStandardMaterial({roughness:.64,metalness:.17}));
  const lit=boxes(group,new T.MeshBasicMaterial({toneMapped:false}));
  const sign=signs(group);
  shellGeometry(box,lit,sign);
  const doors=portal(group,box,lit,sign);
  approach(box,lit,sign,terrain);
  box.finish();
  lit.finish();
  doors(0);
  const light=new T.PointLight(0xc3eeff,70,19,1.45);
  light.position.set(0,5.3,139);
  group.add(light);
  scene.add(group);
  return {
    group,doors,light,
    dispose(){
      group.removeFromParent();
      const materials=new Set();
      group.traverse(o=>{
        if (o.isInstancedMesh || o.isLight) o.dispose();
        o.geometry?.dispose();
        if (o.material) materials.add(o.material);
      });
      for (const m of materials) { m.map?.dispose(); m.dispose(); }
    },
  };
}
