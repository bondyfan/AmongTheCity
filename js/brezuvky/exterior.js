import { roofLights } from './beacons.js';
import { kit } from './kit.js';
import { grounds } from './grounds.js';
import { frontage } from './frontage.js';

const plaster=0xfff7e7, dark=0x382425, oak=0x694331, trim=0x44332e, iron=0x353639;

// Face a window out of a wall. u increases to the observer's right.
function windowAt(k,x,y,z,turn,w=1.6,h=1.48,on=false,frame=oak) {
  const a=turn*Math.PI/2, c=Math.cos(a), s=Math.sin(a);
  const piece=(u,v,t,b,d,l,col,tex,key)=>k.box(x+c*u+s*t,y+v,z-s*u+c*t,b,d,l,col,tex,[0,a,0],{key,yaw:a});
  piece(0,0,.03,w+.15,h+.14,.12,dark);
  for(const u of [-1,1])for(const [lo,hi] of [[-.5,.19],[.19,.5]])
    piece(u*w*.25,h*(lo+hi)/2,.103,w/2,h*(hi-lo),.036,on?0x66544b:0x374957,on?'lit':'flat',
      [x,y,z,turn,u,lo].join('.'));
  for(const side of [-1,1]) {
    piece(side*(w-.065)/2,0,.14,.075,h,.095,frame);
    piece(0,side*(h-.06)/2,.14,w,.067,.095,frame);
    piece(side*w*.39,0,.124,w*.115,h-.11,.016,on?0xf9dfb5:0x9e9786,on?'lit':'flat');
  }
  piece(0,0,.14,.083,h,.095,frame);
  piece(0,h*.19,.14,w,.069,.095,frame);
  piece(0,-h/2-.066,.16,w+.26,.093,.37,trim);
}

// Each ridge carries its own gable, fascia, seams, gutter and downpipes.
function roof(k,x,z,width,len,eave,rise,angle=0,lights=[]) {
  const c=Math.cos(angle),s=Math.sin(angle);
  const at=(u,y,v)=>[x+c*u+s*v,y,z-s*u+c*v];
  const pitch=Math.atan2(rise,width/2), run=width/2+.63, top=eave+rise;
  const panel=(u,y,v,w,h,l,col,tilt,tex)=>k.box(...at(u,y,v),w,h,l,col,tex,[0,angle,tilt,'YXZ']);
  for(const sign of [-1,1]) {
    const slope=-sign*pitch;
    const edgeY=top-run*Math.tan(pitch);
    panel(sign*run/2,(top+edgeY)/2,0,run/Math.cos(pitch)+.05,.21,len+1.15,0x51474a,slope,'seam');
    panel(sign*run,edgeY-.07,0,.15,.25,len+1.18,dark,0,'wood');
    k.rod(at(sign*(run+.12),edgeY-.07,-len/2-.6),at(sign*(run+.12),edgeY-.07,len/2+.6),.15,iron);
    const drain=sign*(width/2+.11);
    k.rod(at(drain,.05,sign*(len/2-.24)),at(drain,edgeY,sign*(len/2-.24)),.115,iron);
    k.rod(at(drain,edgeY,sign*(len/2-.24)),at(sign*run,edgeY,sign*(len/2-.24)),.115,iron);
    for(const end of [-1,1]) panel(sign*run/2,(top+edgeY)/2,end*(len/2+.59),run/Math.cos(pitch)+.16,.22,.11,oak,slope,'wood');
    const gableColor=angle===0 && x!==22.2?plaster:oak;
    k.part('gable','flat',gableColor,...at(0,eave,sign*(len/2-.02)),width,rise,.14,[0,angle,0]);
    for(const v of lights) {
      const u=run*.475;
      panel(sign*u,top-u*Math.tan(pitch)+.165,v,1.42,.14,.96,iron,slope);
      panel(sign*u,top-u*Math.tan(pitch)+.26,v,1.22,.066,.79,0x536273,slope);
    }
  }
  k.rod(at(0,top+.11,-len/2-.64),at(0,top+.11,len/2+.64),.25,trim);
}

function shell(k) {
  const {block,box}=k;
  // Lower doors, terrace doors one storey up and the solid service side.
  block(-5.45,-1.2,-.12,6.35,-.18,0,plaster);
  block(1.2,7.74,-.12,6.35,-.18,0,plaster);
  block(-1.2,1.2,2.55,6.35,-.18,0,plaster);
  block(-5.45,29.08,-.14,6.35,-11.2,-10.9,plaster);
  block(-5.45,-5.2,-.12,3.15,-10.9,-.18,plaster);
  block(-5.45,-5.2,3.15,6.35,-10.9,-8.2,plaster);
  block(-5.45,-5.2,3.15,6.35,-6.4,-.18,plaster);
  block(-5.45,-5.2,5.5,6.35,-8.2,-6.4,plaster);
  block(28.8,29.08,-.12,6.35,-10.9,0,plaster);
  for(const [x0,x1,z] of [[7.74,8,7.26],[15.5,15.78,7.26],[16,16.3,10.82]]) {
    block(x0,x1,-.12,6.35,-.18,z,plaster);
  }
  block(8,15.5,-.13,6.35,7,7.26,plaster);
  block(15.78,16,-.13,6.35,-.18,.03,plaster);
  block(28.1,29.08,-.13,6.35,0,8.15,plaster);
  block(28.1,29.08,2.55,6.35,8.15,10.55,plaster);
  // Double height glazing at the end of the tropical pool.
  const rails=[.04,1.99,2.57,5.39,6.28];
  for(let i=0;i<5;i++)for(let j=1;j<rails.length;j++){
    const left=17.2+i*2.18,right=left+2.18;
    const edges=i===3&&j===1?[left,24.83,right]:[left,right];
    for(let l=1;l<edges.length;l++)block(edges[l-1],edges[l],rails[j-1],rails[j],
      10.55,10.82,0x77b1be,'glass','pool.'+i+'.'+j+'.'+l);
  }
  for (const x of [16.3,28.1]) block(x-.02,x+.92,-.13,6.35,10.55,10.84,plaster);
  for (let i=0;i<6;i++) block(17.13+i*2.18,17.27+i*2.18,-.05,6.35,10.56,10.9,0xf5ebd8,'flat');
  for (const y of rails) block(17.1,28.2,y-.075,y+.075,10.56,10.9,0xf5ebd8,'flat');
  block(24.7825,24.8775,0,2,10.57,10.91,plaster,'flat');
  // Corridor, open into the pool, the pavilion and the courtyard.
  for(const [a,b,y] of [[28.1,34,0],[36,40.65,0],[34,36,2.55]])
    block(a,b,y,3.26,7.92,8.15,plaster);
  block(28.4,40.65,0,3.26,10.55,10.79,oak,'wood');
  box(34.42,3.43,9.37,12.42,.32,3.67,trim,'seam');
  for(const x of [29.9,32.5,37.4,39.62]) {
    windowAt(k,x,1.72,10.8,0,1.65,1.39,x<33);
    windowAt(k,x,1.72,7.92,2,1.65,1.39,x>33);
  }
  block(40.37,40.65,-.13,5.24,-11.48,8.15,plaster);
  block(40.37,40.65,-.13,5.24,10.55,18.28,plaster);
  block(40.37,40.65,3.15,5.24,8.15,10.55,plaster);
  block(53.85,54.15,-.13,5.24,-11.48,18.28,plaster);
  for(const z of [-11.48,18]) block(40.65,53.85,-.13,5.24,z,z+.28,plaster);
  for(const [x0,x1,z0,z1] of [[-5.45,29.08,-11.2,0],[7.74,15.78,0,7.26],[16,29.08,0,10.82],[28.1,40.65,7.92,10.79],[40.37,54.15,-11.48,18.28]])
    box((x0+x1)/2,-.32,(z0+z1)/2,x1-x0,.55,z1-z0,0x675246);
}

function details(k) {
  const {box,rod}=k;
  for(const x of [-3.9,-1.1,1.72,4.52]) windowAt(k,x,4.66,0,0,1.68,1.55,x<2);
  for(const x of [-3.7,-.5,2.7,5.9,9.4,13.2,17,20.8,24.6,27.7]) {
    windowAt(k,x,4.68,-11.2,2,1.66,1.48,x%3>1);
    if(x>6)windowAt(k,x,1.56,-11.2,2,1.72,1.41,x>21);
  }
  for(const z of [-8,-1.7,4.6,14.4]) windowAt(k,40.37,1.605,z,-1,1.65,1.55,z<0);
  for(const z of [-8.3,-2.5,3.4,9.2,15]) windowAt(k,54.15,1.605,z,1,1.65,1.55,z>2);
  for(const z of [-8.6,-4.9,-1.8,2,5.4]) windowAt(k,29.08,1.56,z,1,1.78,1.58,z<0);
  for(const x of [43.45,47.26,51.1]) for(const y of [1.65,4.26]) {
    windowAt(k,x,y,18.28,0,1.77,1.53,x<46);
    windowAt(k,x,y,-11.48,2,1.77,1.53,y<3);
  }
  // Wrap-around balcony, white spandrel with a dark continuous cap.
  for(const [x,z,w,d] of [[11.75,8.02,11.06,1.6],[6.98,4.35,1.52,8.94]]) {
    box(x,3.15,z,w,.22,d,plaster);
  }
  for(const [x,z,w,d] of [[11.75,8.76,11.06,.16],[6.28,4.35,.16,8.94],[17.22,8,.16,1.63]]) {
    box(x,3.64,z,w,.98,d,plaster);
    box(x,4.18,z,w+.09,.19,d+.09,dark,'wood');
    box(x,4.4,z,w,.34,d,0x8dbac8,'glass');
  }
  for(const y of [1.51,4.77]) {
    for(const x of [9.44,13.37]) windowAt(k,x,y,7.26,0,2.05,1.61,y>3);
    for(const z of [1.57,5.18]) windowAt(k,7.74,y,z,-1,1.72,1.6,z===1.57);
  }
  for(let i=0;i<2;i++) {
    const x=6.38+i*.41;
    box(x,1.5,8.55,.09,3.15,.095,oak);
    box(6.38,1.5,8.55-i*.41,.09,3.15,.095,oak);
    for(let j=0;j<5;j++) {
      rod([x,.6*j,8.55],[6.79-i*.41,.6*(j+1),8.55],.04,oak);
      rod([6.38,.6*j,8.55-i*.41],[6.38,.6*(j+1),8.14+i*.41],.04,oak);
    }
  }
  k.solid(6.34,6.84,-.03,3.15,8.1,8.6);
  roof(k,11.82,-5.6,11.2,34.55,6.35,4.49,Math.PI/2,[-14.2,-10.98,-9.87,-6,9,13]);
  roof(k,11.75,3.015,8.04,8.51,6.36,2.93);
  roof(k,22.2,4.79,12.8,12.06,6.36,3.02);
  roof(k,47.26,3.4,13.78,29.76,5.24,4.05,0,[-10,-5.7,-1.3,3.9,9.2,10.4]);
  for(const x of [10.26,13.22]) windowAt(k,x,7.24,7.28,0,1.19,1.31,false);
  for(const [x,z,h] of [[4,-6,12],[13,1.8,10.22],[50.23,-4,9.9],[25,4,9.23]]) {
    box(x,h-1.6,z,.52,3.2,.69,plaster);
    box(x,h,z,.69,.14,.85,iron);
  }
  rod([1,10,-5.65],[1,13.6,-5.65],.08,iron);
  for(const h of [11.77,12.92,13.5]) {
    rod([.08,h,-5.65],[1.92,h,-5.65],.034,iron);
    for(const x of [.23,.62,1,1.38,1.77])rod([x,h,-6],[x,h,-5.3],.027,iron);
  }
}

export function makeExterior({group,damage}) {
  const k=kit(group,damage);
  shell(k); details(k); frontage(k,windowAt); grounds(k);
  const lamps=roofLights(k,group),site=k.batch();
  return {
    solids:site.solids,
    update(dt,p,night,t=0,low=false) {
      site.update(dt,p,night);
      return lamps.update(p,night,t,low);
    },
    dispose() {
      lamps.dispose();
      site.dispose();
    }
  };
}
