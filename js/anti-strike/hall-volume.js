import * as T from 'three';
import { screens } from './hall-projection.js';
import { createTeamGates } from './match-staging.js';
import { hallOriginZ } from './hall-camera.js';

const smooth=T.MathUtils.smoothstep;
const girder=0x465d6e,beam=0x243645,rail=0x95afb9,safety=0xed8d36;
const cold=0xe6fcff;

function batch(parent,name) {
  const part=new T.Object3D(),items=[];
  function box(color,x,y,z,w,h,d,rz=0,rx=0) {
    part.position.set(x,y,z);part.scale.set(w,h,d);part.rotation.set(rx,0,rz);part.updateMatrix();
    items.push([part.matrix.clone(),new T.Color(color)]);
  }
  box.finish=()=>{
    const geometry=new T.BoxGeometry(),n=geometry.attributes.normal,shade=[];
    for(let i=0;i<n.count;i++){
      const k=.74+.19*n.getY(i)+.1*n.getX(i)+.07*n.getZ(i);
      shade.push(k,k,k);
    }
    geometry.setAttribute('color',new T.Float32BufferAttribute(shade,3));
    const mesh=new T.InstancedMesh(geometry,new T.MeshBasicMaterial({fog:false,vertexColors:true}),items.length);
    items.forEach(([matrix,tint],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,tint);});
    mesh.name=name;parent.add(mesh);return mesh;
  };
  return box;
}

function rigging(group) {
  const steel=batch(group,'Vazníky a servisní lávky'),lit=batch(group,'Svítidla'),crane=batch(group,'Mostové jeřáby');
  for(let z=-120;z<=120;z+=24) {
    for(const y of [42,47]) {
      steel(girder,0,y,z,317,.58,.52);
      steel(rail,0,y+.34,z,317,.12,.87);
      steel(beam,0,y-.34,z,317,.12,.87);
    }
    for(let x=-156;x<156;x+=6) {
      steel(girder,x+3,44.5,z,7.77,.34,.36,x%12?.692:-.692);
      if(x%12===0)steel(beam,x,44.5,z,.27,5,.65);
    }
    for(const s of [-1,1]) {
      steel(girder,s*157,22,z,1.4,44,1.5);
      steel(rail,s*156.2,22,z,.23,44,1.9);
      steel(girder,s*151,37,z,14,.78,.85,s*.81);
      for(const y of [1,2.1,3.2])steel(safety,s*156,y,z,.95,.54,1.91);
    }
    for(let x=-144;x<=144;x+=24) {
      steel(beam,x,40,z,.14,4,.14);
      steel(girder,x,38.2,z,4.8,.85,1.8);
      lit(cold,x,37.7,z,4.45,.19,1.58);
      lit(0x9fe5ff,x,38.1,z+.92,4,.12,.09);
    }
  }
  for(let x=-150;x<=150;x+=12)steel(beam,x,47.78,0,.26,.56,257);
  for(const x of [-111,-41,41,111]) {
    const y=34;
    steel(girder,x,y,0,2.2,.43,256);
    for(const side of [-1,1]){
      const xx=x+side;
      steel(safety,xx,y+.92,0,.092,.11,256);
      steel(beam,xx,y-.39,0,.24,.68,256);
      for(let z=-126;z<=126;z+=3)steel(rail,xx,y+.52,z,.11,1.1,.11);
      for(let z=-120;z<=120;z+=24)steel(girder,xx,y+4,z,.15,8,.15);
    }
    for(let z=-120;z<=120;z+=24)lit(safety,x,y-.3,z,1.3,.25,.43);
  }
  for(const z of [-88,-12,62]) {
    const x=z===62?-27:19;
    crane(0xd07830,0,31,z,88,1.65,2.02);
    for(const y of [30.07,31.9])crane(beam,0,y,z,88,.19,2.42);
    crane(girder,x,32.8,z,4.6,1.7,3.1);
    crane(beam,x,30,z,5,1.7,3.3);
    for(const s of [-1,1]){
      crane(beam,x+s*.54,25,z,.09,9,.09);
      crane(rail,s*41,32.38,z,2.9,1.74,4.6);
      for(let i=0;i<5;i++)crane(beam,s*(38-i*.89),31,z+1.05,.44,1.68,.115,.39);
    }
    crane(safety,x,20.56,z,1.8,1.22,1.5);
    for(let i=0;i<3;i++)lit(0xffcb71,x-1+i,29.13,z,.59,.19,.63);
  }
  const main=steel.finish(),lights=lit.finish(),bridge=crane.finish();
  const haze=new T.Color(0x84b9d1),base=new T.Color(),source=main.instanceColor.array.slice();
  return k=>{
    // Keep silhouettes in the projected image. Never turn off the roof.
    for(let i=0;i<main.count;i++)main.setColorAt(i,base.fromArray(source,i*3).lerp(haze,k*.8));
    main.instanceColor.needsUpdate=true;
    lights.material.color.setScalar(2.4-k*1.35);
    bridge.material.color.setRGB(1+k*.52,1+k*.32,1+k*.15);
    bridge.position.y=k*6.2;
  };
}

// A reduced stage set in the city scene. A travelling wave lifts three
// rows of façades into view in the order the floor projector reaches them.
function scenery(root) {
  const rows=[];
  for(const [z,start,height] of [[-60,.14,23],[12,.31,14],[76,.49,9]]) {
    const layer=batch(root,'Kulisy Dead Dust');
    for(let i=-9;i<=9;i++) {
      const x=i*15,d=z+Math.sin(i*37)*7,h=height+4*Math.sin(i*47+z);
      const plaster=[0xe2b384,0xe9c999,0xd78e58,0xffdc9e][(i+9)%4];
      layer(plaster,x,h/2,d,15,h,13);
      layer(0xfde5b1,x,h,d,15.2,.63,13.3);
      layer(0xbd704d,x,h-1,d,15.2,.19,13.36);
      for(let j=0;j<4;j++)for(let y=3;y<h-1.6;y+=3.5) {
        const a=x-5.3+j*3.5;
        layer(0x574743,a,y,d+6.6,1.35,1.97,.24);
        layer(0x347179,a+.92,y,d+6.72,.47,1.89,.16);
        layer(0xf9d9a3,a,y-1,d+6.8,1.9,.18,.62);
      }
      if(i%3===0) {
        layer(plaster,x+2,h+1.8,d,3.8,3.6,3.8);
        layer(0x347179,x+2,h+3.68,d,4.4,.51,4.4);
        layer(0x504840,x+2,h+5,d,.15,3,.15);
      }
    }
    rows.push({mesh:layer.finish(),start,travel:height+10});
  }
  return p=>{
    for(const {mesh,start,travel} of rows){
      const k=smooth(p,start,start+.35);
      mesh.visible=k>0;mesh.position.y=-travel*(1-k);
      mesh.material.color.setRGB(.43+k*.75,.65+k*.45,1);
    }
  };
}

export function createHallVolume(group,{inMatch=false}={}) {
  const root=new T.Group();
  root.name='Anti Strike / 320 × 260 × 50';
  group.add(root);
  if(inMatch) {
    // Match +X points along the hall's -Z. The two gate centres coincide.
    root.rotation.y=-Math.PI/2;root.position.x=hallOriginZ;
  }
  const illuminate=rigging(root),project=screens(root,inMatch);
  const city=inMatch?null:scenery(root);
  const entrance=new T.Group();
  entrance.rotation.y=Math.PI/2;
  entrance.position.z=hallOriginZ;
  root.add(entrance);
  let progress,gates,gateMode;
  function step(dt,value=0,mode) {
    const p=T.MathUtils.clamp(value,0,1);
    if(p===progress && (!p || gateMode===mode || inMatch))return;
    progress=p;
    illuminate(smooth(p,.12,.88));
    project?.(p);
    city?.(p);
    if(!inMatch) {
      if(p>0 && (!gates || gateMode!==mode)) {
        gates?.dispose();
        gates=createTeamGates(entrance,mode);
        gateMode=mode;
      }
      const lifted=smooth(p,.49,.865);
      entrance.visible=lifted>0;
      entrance.position.y=-4.68*(1-lifted);
    }
  }
  step(0,inMatch?1:0);
  return {
    step,
    dispose(){
      gates?.dispose();
      root.removeFromParent();
      const maps=new Set();
      root.traverse(o=>{
        if(o.isInstancedMesh)o.dispose();
        o.geometry?.dispose();o.material?.dispose();
        if(o.material?.map)maps.add(o.material.map);
      });
      maps.forEach(map=>map.dispose());
    },
  };
}
