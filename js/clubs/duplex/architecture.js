import * as T from 'three';
import { studio, sign } from '../materials.js';
import { DOOR, LIFTS, levels, bounds, stair, flight, atrium } from './plan.js';
import { landing } from './lift.js';

const {PI,cos,sin}=Math;
const iron=0x323441, bronze=0xae8059, limestone=0xd6cfc0;
const ice=0x96edff, warm=0xffbc62, plum=0xff297b;
const white=0xfff8ea, blue=0x5297ba;

// Flat and glazed panels of a single finish share geometry and a draw call.
export function panels(root,material) {
  const tiles=[];
  const place=(x,y,z,w,h,d,color,yaw=0)=>tiles.push({x,y,z,w,h,d,color,yaw});
  place.finish=()=>{
    if(!tiles.length)return;
    const mesh=new T.InstancedMesh(new T.BoxGeometry(),material,tiles.length);
    const m=new T.Matrix4(),s=new T.Vector3(),c=new T.Color();
    tiles.forEach(({x,y,z,w,h,d,color,yaw},i)=>{
      m.makeRotationY(yaw).scale(s.set(w,h,d)).setPosition(x,y,z);
      mesh.setMatrixAt(i,m);mesh.setColorAt(i,c.set(color));
    });
    root.add(mesh);
    return mesh;
  };
  return place;
}

export function logo(root,x,y,z,w,yaw=PI) {
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=312;
  const g=canvas.getContext('2d');
  g.fillStyle='#0c0910';g.fillRect(0,0,1024,312);
  g.textAlign='center';g.fillStyle='#fff9f3';g.shadowBlur=15;g.shadowColor='#fed4b2';
  g.font='bold 175px Arial';g.fillText('D U P L E',445,182,740);
  g.shadowColor='#ffd424';g.fillStyle='#ffdb63';
  g.font='900 265px Arial';g.fillText('X',902,245);
  g.font='bold 49px Arial';g.fillText('T H E   R O O F T O P   C L U B',445,257,709);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const m=new T.Mesh(new T.PlaneGeometry(w,w*312/1024),new T.MeshBasicMaterial({map}));
  m.position.set(x,y,z);m.rotation.y=yaw;root.add(m);
}

// Only the opening in the eastern bay and the roof replace stock geometry.
// The street sign and the skyline stay visible outside interior draw range.
export function shell(root) {
  const panel=panels(root,new T.MeshLambertMaterial());
  const trim=panels(root,new T.MeshBasicMaterial());
  panel(DOOR,11.42,2.78,4.52,15.92,5.52,limestone);
  for(let i=0;i<4;i++) {
    const y=5.81+i*3.54;
    for(const s of [-1,1]) {
      panel(DOOR+s*1.04,y,-.065,1.92,2.61,.12,iron);
      panel(DOOR+s*1.04,y,-.135,1.78,2.48,.04,0x57595b);
    }
    panel(DOOR,y-1.35,-.12,4.4,.09,.19,0x938e88);
  }
  panel(2.22,17.92,22,34.78,3.28,34.3,limestone);
  panel(2.22,19.36,22,35.12,.36,34.7,iron);
  panel(-17.4,17.92,24.5,4.4,3.28,29.3,limestone);
  panel(0,21.65,4.98,39,4.14,.11,0x2a2331);
  panel(2.22,23.41,19.98,35.03,.74,38.28,limestone);
  panel(-17.52,23.41,3.28,4.46,.74,4.88,limestone);
  panel(-17.52,23.41,24.31,4.46,.74,29.62,limestone);
  panel(2.5,35.54,16.5,23.62,.45,19.54,iron);
  panel(-14.25,27.74,16.5,10.5,.33,19,iron);
  panel(-2.75,27.88,32.5,33.5,.32,13,iron);
  panel(0,23.07,.82,39.47,.17,.1,iron);
  trim(0,23.14,.753,39.3,.027,.02,warm);
  // Upper glass cube with the monumental corner piers and ribbon windows.
  for(const x of [-9,14])for(let n=0;n<=6;n++)
    panel(x,31.68,7+n*19/6,.39,7.36,.44,iron);
  for(let n=0;n<=8;n++)
    panel(-9+n*23/8,31.68,7,.38,7.36,.4,iron);
  for(const y of [28,32,35.31]){
    panel(2.5,y,6.95,23.57,.28,.35,iron);
    panel(14,y,16.5,.4,.28,19.4,iron);
    trim(2.5,y-.08,6.73,23.57,.046,.032,plum);
    trim(14.23,y-.08,16.5,.044,.046,19.4,plum);
  }
  panel(DOOR,3.53,-.42,4.41,1.39,.76,iron);
  logo(root,DOOR,3.53,-.81,4.32);
  for(const s of [-1,1]) {
    const x=DOOR+s*1.7;
    panel(x,1.42,-.22,.55,2.85,.99,0x261921);
    trim(x+s*.254,1.42,-.725,.036,2.85,.034,warm);
  }
  panel.finish();trim.finish();
  sign(root,'DUPLEX','T H E    R O O F T O P    C L U B',2.5,32.06,6.48,7.8,1.42,'#fff6ee');
  const proxy=panels(root,new T.MeshBasicMaterial());
  proxy(2.5,31.61,16.5,23,7.53,19,0x242143);
  proxy(-2.75,25.79,22.99,33.5,4,32,0x222334);
  for(let n=0;n<8;n++)for(const y of [29.9,33.69]){
    const colour=[0x302558,0x263552,0x43315b,0x4c2854][n%4];
    proxy(-7.56+n*23/8,y,6.972,2.52,3.01,.035,colour);
  }
  for(let n=0;n<13;n++)proxy(-18.1+n*2.52,25.87,6.91,2.39,3.4,.04,n%3?0x40293c:0x493a40);
  proxy(0,24.35,1,39,.047,.05,0xffc478);
  return proxy.finish();
}

function lifts(root,{box,cyl},i) {
  const s=i?1:-1,z=i?9.12:5.82;
  root.userData.leaves=LIFTS.map(x=>landing(root,x,!i));
  box(DOOR,2.89,z,4.12,1.56,.12,0xda7248,2);
  for(const d of [-1,0,1]) {
    const w=d?.59:1.12,x=DOOR+d*1.755;
    box(x,1.06,z,w,2.12,.12,0xda7248,2);
    box(x,.602,z+s*.09,w,1.2,.085,blue);
  }
  box(DOOR,-.04,z-s*.51,4.1,.08,1.26,iron);
  for(const x of LIFTS) {
    for(const d of [-1,1]) {
      box(x+d*.5,1.04,z-s*.39,.115,2.14,1.29,bronze,7);
    }
    box(x+.695,1.11,z+s*.162,.14,.35,.052,iron,7);
    cyl(x+.695,1.1,z+s*.2,.069,.02,.069,ice,1,PI/2);
    sign(root,i?'6  ↓':'0  ↑','',x,2.41,z+s*.14,.38,.175,'#8defff',i?0:PI);
    box(x,3.12,z+s*.16,1.2,.06,.04,0xffcf84,1);
  }
}
export function entry(root,p,clock,plan,rise) {
  const kit=studio(root,p,clock,plan),{box,cyl}=kit;
  box(DOOR,-.08,3,4.14,.16,6.04,0x6d6060,4);
  box(DOOR,-rise/2-.078,-1.2,2.85,.16,Math.hypot(2.4,rise),0x6d6060,4,-Math.atan2(rise,2.4));
  box(DOOR,3.2,3,4.1,.18,6.14,iron);
  for(const s of [-1,1]) {
    const x=DOOR+s*2;
    for(const v of [-.9,-2.5,-4.1]){
      cyl(DOOR+s*1.52,.045,v,.31,.09,.31,chromeColor,7);
      cyl(DOOR+s*1.52,.46,v,.056,.89,.056,chromeColor,7);
      cyl(DOOR+s*1.52,.94,v,.102,.127,.102,warm,7);
      if(v< -1)box(DOOR+s*1.52,.86,v+.8,.038,.068,1.6,0xc52748,5);
    }
    box(x,1.62,3,.14,3.3,6.1,0xc28361,2);
    for(let j=0;j<5;j++) {
      const y=.43+.51*j;
      box(x-s*.14,y,3.64,.24,.046,3,blue);
      box(x-s*.22,y+.033,3.64,.04,.027,3,ice,1);
      for(let n=0;n<10;n++){
        const z=2.35+n*.28;
        cyl(x-s*.145,y+.14,z,.111,.24,.111,n%3?0x36554c:bronze,7);
        cyl(x-s*.145,y+.3,z,.054,.1,.054,bronze,7);
        cyl(x-s*.145,y+.15,z,.116,.08,.116,0xffce95,5);
      }
    }
    for(let j=0;j<4;j++)cyl(DOOR+s*.91,3.08,.78+j*1.37,.19,.075,.19,warm,10);
    box(DOOR+s*1.355,1.34,.59,.09,2.67,1.32,iron,7);
    for(let j=0;j<9;j++)for(const d of [-1,1])
      box(DOOR+s*1.69+d*.069,.17+.29*j,-.765,.164,.022,.02,white,1,0,0,-d*.37);
  }
  lifts(root,kit,0);
  sign(root,'M A I N S T R E A M     /     E D M','',DOOR,2.56,-.52,2.84,.39,'#fff3dc',PI,'#492468');
  sign(root,'DUPLEX','6    ↑    M A I N S T R E A M     /     7    E D M',DOOR,2.89,5.51,2.6,.41,'#ffecce');
  kit.finish();
}
const chromeColor=0xccae83;

function slabs({box},i) {
  const [l,r,a,b]=bounds[i];
  const holes=[];
  if(i<3)holes.push([-19.5,-15.4,i===1?5:5.8,9.12]);
  if(i===2)holes.push([flight.u-flight.half,flight.u+flight.half,flight.start,flight.end]);
  if(i>=3)holes.push([stair.u-stair.outer,stair.u+stair.outer,stair.v-stair.outer,stair.v+stair.outer]);
  if(i===4)holes.push(...atrium);
  const zs=[a,b,...holes.flatMap(h=>h.slice(2))].sort((a,b)=>a-b);
  function slab(x,X,z,Z) {
    if(X-x<.001||Z-z<.001)return;
    box((x+X)/2,-.102,(z+Z)/2,X-x,.204,Z-z,i===2?0x755052:0x454052,4);
  }
  for(let j=1;j<zs.length;j++) {
    const z=zs[j-1],Z=zs[j],mid=(z+Z)/2;
    let x=l;
    for(const [u,U] of holes.filter(h=>mid>h[2]&&mid<h[3]).sort((a,b)=>a[0]-b[0])){
      slab(x,u,z,Z);x=U;
    }
    slab(x,r,z,Z);
  }
  if(i>=3){
    // Fill the square spandrels outside the round stair well.
    const {u,v,outer:R}=stair;
    for(let j=0;j<64;j++){
      const x=-R+(j+.5)*R/32,edge=Math.sqrt(R*R-x*x);
      for(const s of [-1,1])slab(u+x-R/64,u+x+R/64,v+s*(R+edge)/2-(R-edge)/2,v+s*(R+edge)/2+(R-edge)/2);
    }
    box(u+R/2,-.105,v+R/2,R,.21,R,iron,4);
  }
}

function stairs(root,{box,cyl},i) {
  if(i===1){
    const {u,start,end}=flight;
    for(let j=1;j<=24;j++){
      const y=j*4.2/24,z=end-(j-.5)*(end-start)/24;
      box(u,y-.09,z,2.29,.18,.38,iron,7);
      box(u,y-.025,z+.19,2.29,.036,.03,warm,1);
    }
    sign(root,'6  ↑  MAINSTREAM','',u,2.2,end+.25,2.2,.36,'#ffdb98',0);
  }
  if(i<2)return;
  const {u,v,inner,outer}=stair;
  const h=i===4?3.4:levels[i+1]-levels[i];
  cyl(u,h/2,v,inner*2,h,inner*2,0x664238,2);
  if(i===4)return;
  const n=28,da=1.5*PI/n;
  for(let k=0;k<n;k++){
    const a=PI/2+(k+.5)*da,y=h*(k+1)/n;
    function segment(r,dy,width,height,depth,color,style=7) {
      box(u+r*cos(a),y+dy,v+r*sin(a),width,height,depth,color,style,0,-a);
    }
    // Segment each tread radially to keep its outer edge closed.
    for(let j=0;j<4;j++)segment(inner+(j+.5)*.49,-.085,.5,.17,(inner+(j+1)*.49)*da+.02,iron);
    segment(2.32,-.014,1.94,.035,.038,i===2?ice:plum,1);
    for(const r of [inner,outer]) {
      segment(r,.48,.039,.99,.039,bronze);
      const step=h/n,span=r*da,angle=Math.atan2(step,span);
      box(u+r*cos(a),y+.984,v+r*sin(a),.067,.057,Math.hypot(step,span)+.026,
        warm,1,-angle*cos(a),-a,angle*sin(a));
    }
  }
  sign(root,i===2?'7  ↑  EDM':'↑  VIP','',u,1.69,v+inner+.05,1.46,.44,'#a8feff',0);
}

export function buildWalls(root,kit,glass,plan) {
  const {box,cyl}=kit,{i}=plan;
  slabs(kit,i);
  stairs(root,kit,i);
  if(i===2){
    lifts(root,kit,i);
    box(DOOR,2,5.8,4.1,4,.13,iron,7);
    box(DOOR+2,2,7.47,.12,4,3.35,iron,7);
    box(DOOR-2,2,7.47,.12,4,3.35,iron,7);
  }
  for(const {u,v,w,d,h,kind} of plan.blocks) {
    if(kind==='glass'||kind==='rail') {
      const tall=kind==='glass',n=Math.ceil(Math.max(w,d)/(tall?2.8:1.75));
      const dx=w>d?w:0,dz=w>d?0:d;
      glass(u,h/2,v,dx||.038,h,dz||.038,0x647990);
      for(let j=0;j<=n;j++)box(u+dx*(j/n-.5),h/2,v+dz*(j/n-.5),.068,h,.068,iron,7);
      for(const y of [.07,h-.055])box(u,y,v,w+.04,.089,d+.04,bronze,7);
      if(!tall)box(u,.15,v,w,.036,d,i===2?warm:ice,1);
      continue;
    }
    if(kind==='cocktail') {
      cyl(u,.51,v,.079,1.02,.079,iron,7);
      cyl(u,.043,v,.49,.078,.49,iron,7);
      cyl(u,1.06,v,.78,.073,.78,bronze,3);
      cyl(u,1.17,v,.106,.157,.106,white,10);
    }
    if(kind==='shaft') {
      box(-15.45,h/2,v,.13,h,d,iron);
      box(u,h/2,10.2,w,h,.14,iron);
    }
    if(['wall','pier','wc'].includes(kind)) {
      box(u,h/2,v,w,h,d,i===3||kind==='lift'?0xbc6141:0x554956,i===3||kind==='lift'?2:7);
      if(kind==='wc')sign(root,'WC','',u,2.34,v-d/2-.04,1.25,.44,'#88f4ff');
    }
  }
}
