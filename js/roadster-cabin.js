// Two-seat October 2026 prototype. Geometry estimated from Tesla's studio
// photos and Greg Fink's views through the open door, published 16 October.
// https://www.caranddriver.com/photos/a74152694/tesla-roadster-revealed-interior-gallery/
import * as THREE from 'three';
import { finish, BACKLIT, CARBON } from './dashboard-finish.js';

const titanium = finish(0xbbb7ad, .32, .78);
const graphite = finish(0x24252a, .37, .42);
const glass = finish(0x090b0f, .18);
const hide = finish(0x24252b, .69);
const white = finish(0xf6f6f7, .68);
const suede = finish(0x616067, .88);
const grey = finish(0x9b9ba0, .87);
const carbon = finish(0x36383d, .43, .23, CARBON);
const light = finish(0xe71c30, .35, 0, BACKLIT);

// Rounded corners on a thin solid in the XY plane. Shape coordinates are
// the intersections of the straight edges, not the bevel's tangent points.
function plate(points, depth, corner, bevel) {
  const shape = new THREE.Shape();
  const v = points.map(([x,y]) => new THREE.Vector2(x,y));
  for (let i=0; i<v.length; i++) {
    const p=v[i], prev=v[(i+v.length-1)%v.length], next=v[(i+1)%v.length];
    const tangent = q => p.clone().lerp(q, Math.min(.49,corner/p.distanceTo(q)));
    const a=tangent(prev), b=tangent(next);
    if (!i) shape.moveTo(a.x,a.y);
    else shape.lineTo(a.x,a.y);
    shape.quadraticCurveTo(p.x,p.y,b.x,b.y);
  }
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {depth,curveSegments:4,bevelThickness:bevel,
    bevelSize:bevel,bevelSegments:5,bevelEnabled:bevel>0}).translate(0,0,-depth/2);
}

// Sweep an asymmetric section around each handhold. The white outer wrap
// rolls over a narrow metal lip onto the dark, padded inner face.
function handhold(parts, side, radius) {
  const curve = new THREE.CatmullRomCurve3([
    [.053,.052],[.098,.070],[.139,.080],[.16,.071],[.168,.05],[radius,0],
    [.167,-.047],[.158,-.073],[.134,-.078],[.09,-.07],[.052,-.05],
  ].map(([x,y])=>new THREE.Vector3(side*x,y,0)));
  const points=curve.getPoints(40);
  // Cross section in the outward normal and steering axis.
  const profile=[
    [-.015,-.013],[-.012,-.021],[.005,-.022],[.012,-.019],[.016,-.012],
    [.016,.011],[.013,.018],[.010,.020],[.004,.021],[.002,.021],
    [.000,.020],[-.009,.020],[-.015,.014],[-.017,.006],[-.017,-.005],[-.015,-.013],
  ];
  for (const [start,end,mat] of [[0,2,graphite],[2,8,white],[8,9,titanium],[9,15,hide]]) {
    const verts=[], ix=[], stride=end-start+1;
    points.forEach((v,i)=>{
      const d=points[Math.min(i+1,40)].clone().sub(points[Math.max(0,i-1)]).normalize();
      const k=.48+.52*THREE.MathUtils.smoothstep(Math.min(i,40-i),0,13);
      for(let j=start;j<=end;j++){
        const [u,z]=profile[j];
        verts.push(v.x-side*d.y*u*k,v.y+side*d.x*u*k,z*k);
        if(i && j>start) {
          const a=i*stride+j-start;
          if(side<0) ix.push(a-stride-1,a-1,a,a-stride-1,a,a-stride);
          else ix.push(a-stride-1,a,a-1,a-stride-1,a-stride,a);
        }
      }
    });
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
    g.setIndex(ix);
    parts.put(g,mat);
  }
}

export function roadsterYoke(parts, radius, type) {
  const { put, block }=parts;
  const path=[];
  for(const side of [1,-1]) {
    handhold(parts,side,radius);
    // Counterclockwise grip samples, shared with the articulated fingers.
    for(let i=-2;i<=2;i++) path.push(side*radius,side*i*.021);
    const wing=(pts,thickness,mat,z=0,bevel=.002)=>
      put(plate(pts.map(([x,y])=>[side*x,y]),thickness,.006,bevel),mat,0,0,z);
    for(const sy of [-1,1]){
      const fork=[[.052,.049],[.127,.075],[.111,.055],[.064,.035]];
      wing(fork.map(([x,y])=>[x,sy*y]),.014,titanium,-.001);
      wing([[.064,.049],[.111,.065],[.099,.056],[.067,.041]].map(([x,y])=>[x,sy*y]),.003,glass,.009,.0008);
    }
    // Thumb rollers, machined fins, touch keys and rear paddles.
    wing([[.052,.034],[.15,.027],[.158,-.026],[.055,-.033]],.028,graphite);
    wing([[.057,.029],[.146,.023],[.153,-.022],[.056,-.028]],.006,carbon,.016);
    block(glass,.036,.033,.011,side*.114,0,.020,.005);
    put(new THREE.CylinderGeometry(.010,.010,.022,24).rotateZ(Math.PI/2),titanium,side*.114,0,.022);
    for(let i=-3;i<=3;i++) block(glass,.019,.001,.001,side*.114,i*.0027,.032-i*i*.00043);
    for(const sy of [-1,1]){
      put(new THREE.BoxGeometry(.008,.0016,.001).rotateZ(sy*side*.56),light,side*.086,sy*.002,.020);
      wing([[.087,.012],[.147,.044],[.144,.052],[.096,.027]].map(([x,y])=>[x,sy*y]),.006,titanium,-.032);
    }
  }
  // Faceted, tapered airbag pad with a blind-embossed flight emblem.
  const pad=[[-.067,.034],[-.045,.060],[.045,.060],[.067,.034],[.047,-.060],[-.047,-.060]];
  put(plate(pad,.049,.024,.012),hide,0,0,.003);
  put(plate(pad,.006,.026,.004),glass,0,0,.037);
  put(plate(pad.map(([x,y])=>[x*.98,y*.98]),.005,.025,.004),hide,0,0,.039);
  const mark=[[-.023,.008],[-.017,.018],[.017,.018],[.023,.008],[.005,-.016],[-.005,-.016]];
  put(plate(mark,.001,.007,.0005),glass,0,0,.046);
  put(plate(mark.map(([x,y])=>[x*.93,y*.93]),.001,.007,0),hide,0,0,.047);
  for(const side of [-1,1]) {
    const half=[[0,.013],[.003,.009],[.005,-.004],[.008,-.008],[.003,-.006],[.002,-.012],[0,-.013]];
    put(plate(half.map(([x,y])=>[side*x,y]),.001,.001,0),graphite,0,0,.048);
  }
  const geo=parts.build();
  geo.userData.grip={path,tube:.017,type,yoke:true};
  return geo;
}

export function roadsterDoor(s,side,parts) {
  const {put,block}=parts;
  const x=s.dwHi-.049, y=s.beltY, a=s.dashZ, b=s.bpillarZ-.012;
  const panel=(pts,mat,d,offset,r=.03)=>{
    const g=plate(pts,d,r,.004);
    put(g.rotateY(-Math.PI/2),mat,side*(x-offset),y,0);
  };
  block(carbon,.055,.137,b-a,side*x,y-.067,(a+b)/2,.016);
  block(suede,.057,.024,b-a,side*x,y-.011,(a+b)/2,.01);
  block(titanium,.004,.004,b-a,side*(x-.029),y-.021,(a+b)/2);
  panel([[a,-.142],[b,-.076],[b,-.355],[a+.15,-.34],[a,-.27]],white,.033,0,.06);
  panel([[a+.096,-.17],[b,-.098],[b,-.332],[a+.20,-.311],[a+.06,-.263]],light,.007,.022,.042);
  panel([[a+.105,-.175],[b,-.104],[b,-.325],[a+.20,-.305],[a+.07,-.261]],hide,.012,.029,.045);
  block(hide,.089,.104,.49,side*(x-.032),y-.348,s.seatZ-.075,.026);
  block(white,.102,.069,.48,side*(x-.054),y-.318,s.seatZ-.08,.032);
  block(glass,.023,.011,.087,side*(x-.050),y-.282,s.seatZ-.24,.004);
  block(titanium,.021,.005,.034,side*(x-.050),y-.275,s.seatZ-.24,.002);
  return parts.build();
}

// Luminous lettering on the bridge below each head cushion. Merge the
// strokes into the seat so there is no second texture or transparent pass.
function seatScript(put,x,y,z,rake) {
  const glyphs={
    R:['0006262303','0320'], O:['0006262000'], A:['00062620','0323'],
    D:['00061625211000'], S:['260603232000'], T:['0626','1610'], E:['26060020','0323'],
  };
  const names='ROADSTER';
  for(let i=0;i<names.length;i++){
    for(const line of glyphs[names[i]]){
      const xy=j=>[.048-.0125*i-.004*Number(line[j])-.00036*Number(line[j+1]),.0015*(Number(line[j+1])-3)];
      for(let j=2;j<line.length;j+=2){
        const [u,v]=xy(j-2),[a,b]=xy(j);
        const stroke=new THREE.BoxGeometry(Math.hypot(a-u,b-v)+.001,.0017,.001);
        stroke.rotateZ(Math.atan2(b-v,a-u)).translate((a+u)/2,(b+v)/2,0);
        put(stroke.rotateX(rake),light,x,y,z);
      }
    }
  }
}

function buckets(s,{put,block}) {
  const y=s.floorY+.047, z=s.seatZ, rake=.29;
  for(const side of [-1,1]){
    const x=side*s.seatX;
    // The shell flares over the shoulder and runs continuously to the head.
    const back=(pts,mat,d,dz,r=.033,bevel=.012)=>{
      const g=plate(pts,d,r,bevel);
      put(g.translate(0,0,dz).rotateX(rake),mat,x,y,z+.145);
    };
    const outline=[[-.206,0],[-.20,.32],[-.234,.52],[-.191,.654],[-.114,.765],
      [.114,.765],[.191,.654],[.234,.52],[.20,.32],[.206,0]];
    back(outline,carbon,.062,.047,.07);
    back(outline.map(([a,b])=>[a*.975,b*.99]),white,.058,.007,.062,.021);
    back([[-.097,.613],[-.071,.683],[.071,.683],[.097,.613]],glass,.01,-.051,.015,.006);
    block(white,.163,.11,.08,x,y+.701,z+.269,.035,-rake);
    seatScript(put,x,y+.629*Math.cos(rake)+.066*Math.sin(rake),
      z+.145+.629*Math.sin(rake)-.066*Math.cos(rake),rake);
    for(const sg of [-1,1]){
      back([[.114,.028],[.192,.02],[.206,.472],[.156,.405]].map(([u,v])=>[u*sg,v]),grey,.063,-.055,.046,.023);
      block(grey,.094,.12,.43,x+sg*.187,y+.036,z,.041);
      block(white,.081,.082,.448,x+sg*.191,y+.10,z+.004,.032);
    }
    block(white,.329,.082,.461,x,y-.008,z-.083,.035);
    block(white,.314,.067,.153,x,y+.017,z-.264,.029,.08);
    block(glass,.039,.071,.061,x-side*.161,y+.068,z+.048,.012,-.24);
    block(0x9a1926,.027,.014,.028,x-side*.161,y+.102,z+.04,.005);
  }
  block(grey,.377,.183,.602,0,y+.061,z+.04,.046);
  block(white,.346,.081,.589,0,y+.179,z+.048,.037);
}

export function roadsterDash(s,wx,parts) {
  const {put,block}=parts;
  const {beltY:y, dashZ:z, cowlZ, iwF:w, wheelY, wheelZ, rake}=s;
  const depth=z-cowlZ;
  // Chamfered shelf with a notch around the steering column.
  block(hide,2*w,.176,depth,0,y-.123,z-depth/2,.033);
  const lip=[[ -w+.009,cowlZ+.012 ],[w-.009,cowlZ+.012],[w-.009,z-.042],
    [w-.092,z+.026],[wx+.138,z+.026],[wx+.076,z-.121],
    [wx-.076,z-.121],[wx-.138,z+.026],[-w+.092,z+.026],[-w+.009,z-.042]];
  put(plate(lip,.026,.027,.007).rotateX(Math.PI/2),carbon,0,y-.028,0);
  put(plate(lip.map(([x,v])=>[x*.99,v-.009]),.013,.018,.005).rotateX(Math.PI/2),suede,0,y-.009,0);
  block(hide,.209,.013,.18,wx,y-.031,z-.034,.006);
  block(carbon,.176,.065,.141,wx,y-.061,z+.016,.023);
  const column=(r0,r1,h,axial,mat)=>{
    put(new THREE.CylinderGeometry(r0,r1,h,36).rotateX(Math.PI/2-rake),mat,
      wx,wheelY-axial*Math.sin(rake),wheelZ-axial*Math.cos(rake));
  };
  column(.055,.078,.29,.166,graphite);
  column(.061,.062,.02,.088,glass);
  column(.061,.061,.003,.077,titanium);
  column(.055,.056,.055,.049,carbon);
  block(hide,2*w-.014,.206,.067,0,y-.283,z+.003,.029);
  block(carbon,.438,.28,.036,wx,.314,z+.034,.015);
  block(carbon,2*w-.058,.075,.071,0,y-.163,z+.016,.016);
  block(glass,2*w-.048,.063,.029,0,y-.083,z+.008,.013);
  block(light,2*w-.081,.004,.012,0,y-.103,z+.027,.002);
  block(graphite,2*w-.084,.009,.033,0,y-.116,z+.026,.004);
  for(const sg of [-1,1]){
    const bar=new THREE.BoxGeometry(.091,.018,.042).rotateZ(.69*sg);
    put(bar,carbon,sg*(w-.061),y-.088,z+.022);
  }
  // Slim horizontal display on a hidden central pedestal.
  const panel={x:0,y:y-.038,z:z+.116,w:.372,h:.224,tilt:.16,centre:true};
  const {w:pw,h:ph,y:py,z:pz,tilt}=panel;
  block(graphite,pw+.016,ph+.016,.017,0,py-.002,pz-.012,.008,tilt);
  block(glass,pw+.013,ph+.013,.009,0,py-.001,pz-.006,.004,tilt);
  block(carbon,.105,.127,.1,0,py-.059,pz-.067,.019,tilt);
  // Sloped charging tray and carbon spine. No shifter or cupholders.
  const angle=.994;
  block(carbon,.332,.162,.52,0,s.floorY+.083,z+.278,.045);
  for(const [w,h,d,t,mat] of [[.217,.334,.046,-.024,carbon],[.202,.321,.02,.007,titanium],
    [.184,.304,.018,.014,glass],[.156,.274,.007,.024,suede]]){
    block(mat,w,h,d,0,.401+t*Math.sin(angle),z+.237+t*Math.cos(angle),Math.min(.014,d/2),angle);
  }
  for(const side of [-1,1]){
    const x=wx+side*.089, h=side<0?.08:.119;
    block(glass,.022,.155,.018,x,.381,z+.055,.006,.05);
    block(graphite,.068,h,.017,x,.307,z+.087,.007,.22);
    for(let i=-1;i<=1;i++) block(titanium,.004,h-.009,.005,x+i*.016,.307,z+.097,0,.22);
  }
  buckets(s,parts);
  return panel;
}
