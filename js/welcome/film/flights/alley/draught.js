import { DoubleSide, Mesh, MeshStandardMaterial } from 'three';
import { Batch } from '../../../../railfleet/geometry.js';
import { contacts } from './model.js';

function receipt() {
  const b=new Batch();
  // Printed rows follow the creases and the rolled-up end of the slip.
  const fold=[[-.083,.022],[-.059,.004],[-.017,0],[.022,.008],[.057,.002],[.078,.011]];
  for (let i=1; i<fold.length; i++) {
    const [z,y]=fold[i-1], [end,h]=fold[i];
    b.face(0xe4ddca,[-.04,y,z],[-.04,h,end],[.04,h,end],[.04,y,z]);
    for (let j=0; j<3; j++) {
      const row=z+(end-z)*(.16+.29*j);
      const level=y+(h-y)*(row-z)/(end-z)+.0005;
      const bottom=level+.002*(h-y)/(end-z);
      const right=j===2 ? .009 : .028;
      b.face(i===1 ? 0x386176 : 0x8c8377,[-.029,level,row],[-.029,bottom,.002+row],
        [right,bottom,.002+row],[right,level,row]);
    }
  }
  return b.finish();
}

function leaf() {
  const b=new Batch();
  const tip=[0,.019,.058], base=[0,0,-.042], vein=[.003,.014,.003];
  for (const s of [-1,1]) {
    const edge=[s*.033,.003,-.007], point=[s*.026,.016,.029];
    b.face(0xb37636,base,edge,vein);
    b.face(0x9c5e2a,vein,edge,point);
    b.face(0xbf873d,vein,point,tip);
  }
  b.rod(base,[.012,.003,-.069],.003,0x71412a);
  return b.finish();
}

// The leaf lifts first on the approach. Then the pressure front catches
// a receipt beyond the cat. The small second arc loses most of its energy.
// A direct function of the flight clock keeps pausing and seeking exact.
export function draught(parent,mobile,reduced) {
  function loose(name,geo,x,z,dx,dz,start,duration,height,width) {
    const paper=new Mesh(geo,new MeshStandardMaterial({vertexColors:true,roughness:.89,side:DoubleSide}));
    paper.name=name;
    paper.receiveShadow=true;
    const shade=contacts(mobile);
    shade.shadow(0,0,width,width*1.65,.67);
    const shadow=shade.mesh();
    parent.add(paper,shadow);
    let floor0, floor1;
    function place(level) {
      floor0=level(x,z);
      floor1=level(x+dx,z+dz);
    }
    function sample(u) {
      const t=reduced ? 0 : Math.max(0,Math.min(1,(u-start)/duration));
      const drift=1-(1-t)**2;
      const first=t<.76, arc=first ? t/.76 : (t-.76)/.24;
      const lift=4*arc*(1-arc)*(first ? 1 : .1);
      const floor=floor0+(floor1-floor0)*drift;
      const px=x+dx*drift, pz=z+dz*drift;
      const yaw=-.67+1.91*drift;
      paper.position.set(px,floor+.008+height*lift,pz);
      paper.rotation.set(.48*lift*Math.sin(t*9),yaw,.61*lift*Math.cos(t*12),'YXZ');
      shadow.position.set(px,floor+.005,pz);
      shadow.rotation.y=yaw;
      shadow.scale.setScalar(1+.74*lift);
      shadow.material.opacity=1-.86*lift;
    }
    return {place,sample};
  }
  const slip=loose('Loose receipt',receipt(),.741,.183,.704,.186,.776,.162,.133,.071);
  const blade=mobile ? null : loose('Dry leaf',leaf(),-1.43,-.33,.512,.14,.626,.113,.082,.052);
  return {
    place(level) { slip.place(level); blade?.place(level); },
    sample(u) { slip.sample(u); blade?.sample(u); },
  };
}
