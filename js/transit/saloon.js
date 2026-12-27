import * as THREE from 'three';
import { Soup } from '../carbody.js';
import { avatar } from '../characters/avatars.js';
import { seatedBody, whoIs } from '../characters/seated.js';

const fabric = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.72});
let fittings;

function furniture() {
  const s=new Soup(true);
  function block(hex,x,y,z,w,h,d,angle=0) {
    const geo=new THREE.BoxGeometry(w,h,d).rotateX(angle).translate(x,y,z);
    s.add(geo,{c:new THREE.Color(hex).toArray(),r:.7,m:0});
  }
  const grey=0x42494e, rail=0xf5b738, lining=0x9ca5a5;
  // Keep the deck and liners inside the rear wheel tubs. Continue the
  // floor above the tyres and leave wells open at the two double doors.
  block(grey,0,.443,.24,2.32,.074,5.1);
  block(grey,0,.443,4,1.56,.074,2.36);
  block(lining,0,2.717,1.48,2.31,.04,7.62);
  block(grey,0,1.54,5.17,2.35,2.22,.07);
  block(grey,0,.759,4,1.56,.55,2.3);
  block(grey,0,1.006,4,2.29,.056,2.3);
  for (const sign of [-1,1]) {
    const x=sign*.819;
    const walls=sign<0 ? [[-2.27,5.16]] : [[-2.27,-.94],[.56,1.56],[2.86,5.16]];
    for (const [a,b] of walls) {
      block(lining,sign*1.179,1.149,(a+b)/2,.038,.303,b-a);
      block(grey,sign*1.17,1.303,(a+b)/2,.085,.023,b-a);
    }
    block(rail,sign*.515,2.259,1.35,.033,.036,7.0);
    for(const z of [-2.14,-.96,.572,1.53,2.87,4.52]) {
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
      if(sign>0 && (Math.abs(z)<.8 || z===2.27)) continue;
      const y=z>3 ? 1.43 : 1.041;
      block(grey,x,y-.3,z,.125,.51,.127);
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
export function saloon(root,index) {
  fittings ??= furniture();
  const mesh=new THREE.Mesh(fittings,fabric);
  mesh.name='Transit seats';
  root.add(mesh);
  const riders=[];
  for(const [x,y,z,offset] of [[-.819,1.041,1.19,1],[.819,1.43,3.54,4]]) {
    const id=whoIs('@civ'+((index+offset)%6))?.body;
    const model=id && avatar(id);
    if(!model) continue;
    const rider=seatedBody(model,null,false);
    rider.group.position.set(x,rider.group.position.y+y,z);
    root.add(rider.group);
    riders.push(rider);
  }
  return riders;
}
