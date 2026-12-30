import * as THREE from 'three';
import { Soup } from '../carbody.js';
import { avatar } from '../characters/avatars.js';
import { seatedBody, whoIs } from '../characters/seated.js';
import { BUS_FLOOR } from '../transitbody.js';

const fabric = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.72});
const fittings=new Map();

function furniture(trolley) {
  const s=new Soup(true);
  function block(hex,x,y,z,w,h,d,angle=0) {
    const geo=new THREE.BoxGeometry(w,h,d).rotateX(angle).translate(x,y,z);
    s.add(geo,{c:new THREE.Color(hex).toArray(),r:.7,m:0});
  }
  const grey=0x42494e, rail=0xf5b738, lining=0x9ca5a5;
  // One level aisle from the front step to the back wall. Widen it only
  // outside the wheel wells. The trolley's third door is behind the axle.
  const end=trolley ? 5.86 : 5.22, axle=trolley ? 3.7 : 3.4;
  const deck=(a,b,w)=>block(grey,0,BUS_FLOOR-.037,(a+b)/2,w,.074,b-a);
  deck(-end,-axle-.59,2.30);
  deck(-axle-.59,-axle+.59,1.56);
  deck(-axle+.59,axle-.59,2.32);
  deck(axle-.59,axle+.59,1.56);
  deck(axle+.59,end,2.30);
  const cab=trolley ? -2.95 : -2.35;
  block(lining,0,2.717,(end+cab)/2,2.31,.04,end-cab);
  block(grey,0,1.54,end,2.30,2.22,.07);
  const posts=trolley ? [-2.7,-.79,.79,2.77,4.35] : [-2.14,-.96,.572,1.53,2.87,4.52];
  for (const sign of [-1,1]) {
    const x=sign*.819;
    for (const z of [-axle,axle]) {
      block(grey,sign*.865,1.011,z,.57,.046,1.18);
      block(grey,sign*.592,.735,z,.025,.507,1.18);
      for (const dz of [-.566,.566])
        block(grey,sign*.868,.735,z+dz,.55,.507,.035);
    }
    const walls=sign<0 ? [[cab,end]] : trolley ? [[cab,-.75],[.75,4.41]]
      : [[cab,-.94],[.56,1.56],[2.86,end]];
    for (const [a,b] of walls) {
      block(lining,sign*1.167,1.11,(a+b)/2,.038,.213,b-a);
      block(grey,sign*1.151,1.216,(a+b)/2,.069,.023,b-a);
    }
    block(0xf1eddd,sign*.673,2.684,(end+cab)/2,.085,.028,end-cab-.25);
    block(rail,sign*.515,2.259,(end+cab)/2,.033,.036,end-cab);
    for(const z of posts) {
      block(rail,sign*.515,1.587,z,.036,2.21,.036);
      block(grey,sign*.515,1.399,z,.056,.11,.06);
    }
    for (const z of [-.47,.09,1.95,2.48]) {
      block(grey,sign*.515,2.188,z,.027,.154,.034);
      block(rail,sign*.515,2.11,z,.028,.022,.149);
      block(rail,sign*.515,2.014,z,.028,.022,.149);
      for (const dz of [-.064,.064]) block(rail,sign*.515,2.06,z+dz,.028,.095,.021);
    }
    for (const z of [-1.56,-.63,.19,1.19,2.27,3.54,4.53]) {
      // Keep the boarding wells clear on the kerb side.
      if(sign>0 && (Math.abs(z)<.8 || (trolley ? z===4.53 : z===2.27))) continue;
      const y=z>3 ? 1.43 : 1.041;
      const base=Math.abs(z-axle)<.59 ? 1.034 : BUS_FLOOR;
      block(grey,x,(y-.106+base)/2,z,.125,y-.106-base,.127);
      block(0x235979,x,y-.058,z,.49,.108,.484);
      block(0x164460,x,y+.31,z+.226,.49,.667,.089,.129);
      block(rail,x,y+.65,z+.278,.423,.037,.037);
    }
  }
  return s.build();
}

// Only instantiated while StreetCrew is already drawing the live driver
// through the nearby panes. These riders occupy display seats in the rear.
// No physics bodies or extra simulated pedestrians.
export function saloon(root,index,kind='bus') {
  const trolley=kind==='trolleybus';
  if (!fittings.has(trolley)) fittings.set(trolley,furniture(trolley));
  const mesh=new THREE.Mesh(fittings.get(trolley),fabric);
  mesh.name='Transit seats';
  root.add(mesh);
  const riders=[];
  for(const [x,y,z,offset] of [[-.819,1.041,1.19,1],[.819,1.43,3.54,4]]) {
    const id=whoIs('@civ'+((index+offset)%6))?.body;
    const model=id && avatar(id);
    if(!model) continue;
    const rider=seatedBody(model,null,false);
    // Drop the shins below the knees and rest the hands in the lap.
    // The car pose stretches both feet into the back of the next seat.
    rider.sitPose(1,0,true);
    rider.group.position.set(x,rider.group.position.y+y-.017,z);
    root.add(rider.group);
    riders.push(rider);
  }
  return riders;
}
