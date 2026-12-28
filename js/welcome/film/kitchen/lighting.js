import { flatLight } from '../../../roomlight.js';
import { ease } from './studio.js';

// The room pass already evaluates the deformed normals of the residents.
// Put its warm source just behind the cook, not between her and the lens.
// updateRoom resets these uniforms before the next room is drawn.
export function lightKitchen() {
  const {flatSun, flatLamp, flatSize, flatOrigin}=flatLight;
  if (!flatOrigin.value.w || !flatSize.value.x) return;
  const sun=flatSun.value;
  sun.set(.24+.44*sun.x,.08,0,.92);
  flatLamp.value.set(flatSize.value.x-2.14,.28,4.35,0);
}

// Small receiver maps stay on the actual furniture as the camera moves.
// Blend cool occlusion with the strip's amber light on the glazed tiles.
export function bounce(art,stage,unit,table,gran) {
  const r=unit.span/2, end=r-.165, run=.59*Math.floor((r-.94)/.59);
  const mid=end-.5*run;
  const shade=art.paint({map:art.fade,color:0x170e20,transparent:true,opacity:.57,depthWrite:false});
  function surface(name,x,y,z,w,h,wall,mat=shade) {
    const m=art.mesh(stage,name,art.plane,mat);
    m.position.set(x,y,z);
    m.scale.set(w,h,1);
    if(wall) m.rotation.y=Math.PI;
    else m.rotation.x=-Math.PI/2;
    return m;
  }
  function map(sample) {
    const size=128, bytes=new Uint8Array(size*size*4);
    for(let i=0;i<size*size;i++) {
      const [red,green,blue,a]=sample((i%size+.5)/size,((i>>7)+.5)/size);
      bytes.set([red,green,blue,Math.min(255,255*a)],i*4);
    }
    return art.paint({map:art.texture(size,bytes),transparent:true,depthWrite:false});
  }
  const kitchen=map((u,v)=>{
    const x=u*run, lamp=Math.exp(-((x-1.08)**2)*1.58);
    const k=lamp*ease(v,.02,.94);
    const falloff=.29+.38*(1-lamp)+.17*(1-v);
    return [13+226*k,9+122*k,13+34*k,falloff+.36*k];
  });
  surface('Light under cupboards',mid,1.235,-.221,run,.577,true,kitchen);
  const window=map((u,v)=>{
    const x=u*run-.32*v, band=ease(x,.61,.79)*(1-ease(x,1.29,1.52));
    const joint=u*run/.59, seam=Math.abs(Math.sin(joint*Math.PI));
    return [6,10,19,.48-.36*band+.23*(1-ease(seam,0,.16))+.17*(1-v)];
  });
  surface('Window on cupboard doors',mid,1.8,-.508,run,.529,true,window);
  surface('Window on enamel',r-.47,.94,-1.529,.64,1.86,true,
    map((u,v)=>[8,16,30,.18+.21*u+.27*v-.16*ease(u+v,.83,.94)]));
  surface('Counter bounce',mid,.949,-.49,run,.65,false,
    map((u,v)=>[21,9,5,.16+.55*v**4+.2*(1-ease(u,0,.57))]));
  surface('Hob shadow',r-1.19,.979,-.534,.59,.39,false);
  surface('Cutting board shadow',r-1.68,.951,-.49,.69,.52,false);
  for(let i=0;i<4;i++) {
    const x=r-1.8+i*.085, z=-.506-Math.sin(i)*.045;
    surface('Fruit shadow',x-.015,.995,z+.013,.16,.124,false);
  }
  // Soften the cook's silhouette on the wall behind the pot. Her head
  // and shoulders throw separate shadows as she turns towards the table.
  surface('Light fading across the door',0,1.04,-.125,1.15,2.06,true,
    map((u,v)=>[6,10,20,.23+.24*u+.12*v]));
  const cook=stage.getObjectByName('gran');
  const head=surface('Head on tile',0,1.445,-.228,.63,.54,true);
  const shoulder=surface('Shoulder on tile',0,1.092,-.226,1.04,.91,true);
  const legs=['gran','boy','girl'].map((name,i)=>{
    const body=stage.getObjectByName(name);
    const penumbra=surface('Floor shadow '+name,0,.024,0,.74,i?1.32:1.55,false);
    const spill=surface('Shadow on table '+name,0,.462,0,.45,.43,false);
    const reach=art.paint({map:art.fade,color:0x201620,transparent:true,depthWrite:false});
    spill.material=reach;
    return ()=>{
      const {x,y,z}=body.position;
      const dx=x-(r-2.14), dz=z+.28;
      penumbra.position.set(x+.195*dx,y+.01,z+.195*dz);
      penumbra.rotation.order='YXZ';
      penumbra.rotation.y=Math.atan2(dx,dz);
      const ox=Math.max(-.28,Math.min(.28,x-table.x));
      spill.position.set(table.x+ox,.462,table.z+.042);
      reach.opacity=.54*(1-ease(Math.hypot(x-table.x-ox,z-table.z-.042),.38,1.08));
      spill.visible=reach.opacity>.005;
    };
  });
  return ()=>{
    head.position.x=cook.position.x-.21+.081*Math.sin(gran.head.rotation.y);
    shoulder.position.x=cook.position.x-.249+.1*gran.chest.rotation.y;
    for(const move of legs) move();
  };
}
