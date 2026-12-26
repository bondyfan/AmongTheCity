import * as THREE from 'three';
import { drums } from './plan.js';
import { sills,shafts } from './hall.js';

// Single transparent mesh. Vertices stay in local metre coordinates even
// at the western end of the Czech map. Keep the gaps between sliding leaves.
export function glazing(){
  const pos=[],index=[];
  function quad(a,b,c,d){
    const i=pos.length/3;
    pos.push(...a,...b,...c,...d);index.push(i,i+1,i+2,i,i+2,i+3);
  }
  for(let i=0;i<sills.length;i+=2){
    const a=sills[i],b=sills[i+1];
    quad([a,.33,93.15],[b,.33,93.15],[b,2.7,93.15],[a,2.7,93.15]);
  }
  quad([-5.5,12.76,-8.6],[17.8,12.76,-8.6],[17.8,12.76,-4.65],[-5.5,12.76,-4.65]);
  function turret(u,v,r,y,h){
    const profile=[[r,y],[r,h],[.907*r,h+.38*r],[.65*r,h+.66*r],[.31*r,h+.81*r],[.001,h+.84*r]];
    for(let i=0;i<16;i++){
      const p=(j,l)=>[u+Math.sin(j*Math.PI/8)*profile[l][0],profile[l][1],v+Math.cos(j*Math.PI/8)*profile[l][0]];
      for(let j=0;j<profile.length-1;j++)quad(p(i,j),p(i+1,j),p(i+1,j+1),p(i,j+1));
    }
  }
  for(const x of drums)turret(x,100.3,3,.54,9.18);
  for(const [x,v] of shafts)turret(x,v,2.5,7.58,13.45);
  for(const z of [-62,-95]){
    const p=(x,i)=>[x,14.1+Math.sin(i*Math.PI/14)*10.9,z+Math.cos(i*Math.PI/14)*16.5];
    for(let i=0;i<14;i++){
      if(i>=5 && i<9)quad(p(-113.8,i),p(114.2,i),p(114.2,i+1),p(-113.8,i+1));
      for(const x of [-113.8,114.2]){
        const a=p(x,i),b=p(x,i+1);
        quad(a,b,[x,13.6,b[2]],[x,13.6,a[2]]);
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setIndex(index);geo.computeVertexNormals();
  const mat=new THREE.MeshLambertMaterial({color:0x91b3c4,opacity:.36,transparent:true,side:THREE.DoubleSide,depthWrite:false});
  mat.forceSinglePass=true;
  const mesh=new THREE.Mesh(geo,mat);mesh.renderOrder=2;
  return mesh;
}
