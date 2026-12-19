import * as T from 'three';
import { Bag } from '../airliner-geom.js';
import { MISSIONS } from './profile.js';

const dark = 0x18202d, white = 0xedece7, steel = 0x7d8a98, silver = 0xbdc9cc;
const phi = Math.PI*2;

// Bake each independently moving part into one draw. All dimensions in metres.
export function parts(parent, lit = false) {
  const b = new Bag();
  return {
    add(g, c) { b.add(g, c); },
    box(x,y,z,w,h,d,c,ry=0,rx=0,rz=0) {
      b.add(new T.BoxGeometry(w,h,d).rotateX(rx).rotateZ(rz).rotateY(ry).translate(x,y,z), c);
    },
    tube(x,y,z,top,bottom,h,c,n=48) {
      b.add(new T.CylinderGeometry(top,bottom,h,n).translate(x,y,z),c);
    },
    finish() {
      const mat = lit ? new T.MeshBasicMaterial({vertexColors:true,toneMapped:false})
        : new T.MeshStandardMaterial({vertexColors:true,metalness:.13,roughness:.55});
      mat.defines={ATC_NO_EDGE:''};
      const mesh = new T.Mesh(b.build(),mat);
      mesh.castShadow = mesh.receiveShadow = !lit;
      parent.add(mesh);
      return mesh;
    },
  };
}

function markings(parent, heavy) {
  const canvas = document.createElement('canvas');
  canvas.width=1024; canvas.height=192;
  const g = canvas.getContext('2d');
  g.fillStyle='#192e48'; g.font='italic 900 133px Arial'; g.textAlign='center';
  g.fillText(heavy ? 'FALCON   H' : 'FALCON   9',512,145);
  g.lineWidth=7; g.strokeStyle=heavy?'#d46535':'#1872a5';
  g.beginPath(); g.moveTo(692,160); g.quadraticCurveTo(763,27,998,12); g.stroke();
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  const geo=new T.CylinderGeometry(1.86,1.86,10,24,1,true,-.5,1);
  const uv=geo.attributes.uv;
  for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getY(i),1-uv.getX(i));
  const mat=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false});
  mat.defines={ATC_NO_EDGE:''};
  for(const a of [0,Math.PI]) {
    const mesh=new T.Mesh(geo,mat);
    mesh.position.y=25; mesh.rotation.y=a;
    parent.add(mesh);
  }
}

function core(side,heavy) {
  const root = new T.Group(), p = parts(root);
  p.tube(0,20.8,0,1.85,1.85,35.6,white);
  p.tube(0,2.4,0,1.86,1.68,2.5,dark);
  for (const y of [3.7,6,12,16,19,31,34,37,38.5])
    p.tube(0,y,0,1.858,1.858,.06,silver);
  for(let i=0;i<9;i++) {
    const x=i ? Math.sin(i*phi/8)*1.15 : 0, z=i ? Math.cos(i*phi/8)*1.15 : 0;
    p.tube(x,.79,z,.25,.435,1.55,steel,16);
    p.tube(x,.08,z,.4,.4,.17,dark,16);
    p.tube(x,.17,z,.44,.44,.08,silver,16);
  }
  for(let i=0;i<4;i++) {
    const a=phi*(i+.5)/4, x=Math.sin(a), z=Math.cos(a);
    // Stowed legs, raceways and grid fins
    p.box(x*1.86,20.65,z*1.86,.13,35,.11,silver,a);
    p.box(x*1.94,8,z*1.94,.76,10.6,.18,dark,a,.01);
    p.box(x*2.04,7,z*2.04,.24,7.9,.12,0x414653,a);
    p.box(x*1.97,13.4,z*1.97,.41,.38,.16,steel,a);
    p.box(x*1.91,36.8,z*1.91,1.31,1.88,.17,dark,a);
    for(let j=-2;j<=2;j++) {
      p.box(x*2+z*j*.25,36.8,z*2-x*j*.25,.042,1.78,.07,steel,a);
      p.box(x*2,36.8+j*.36,z*2,1.26,.04,.07,steel,a);
    }
  }
  if(side) {
    p.tube(0,40.5,0,.68,1.85,3.8,white);
    p.tube(0,42.84,0,.12,.68,.88,white);
    p.tube(0,39.13,0,1.75,1.79,.15,dark);
  } else {
    p.tube(0,41.4,0,1.86,1.86,5.6,dark);
    p.tube(0,44.08,0,1.873,1.873,.23,steel);
    markings(root, heavy);
  }
  p.finish();
  return root;
}

function upperStage(heavy) {
  const root=new T.Group(), p=parts(root);
  p.tube(0,42.84,0,.56,1.36,3.34,steel);
  p.tube(0,41.23,0,1.34,1.34,.16,dark);
  p.tube(0,51.42,0,1.85,1.85,14.4,white);
  p.tube(0,59.1,0,1.97,1.85,.96,steel);
  for (const y of [44.5,45,46.8,54,56.5,58.4]) p.tube(0,y,0,1.864,1.864,.065,silver);
  for(const s of [-1,1]) {
    p.box(1.83*s,51.5,0,.15,14.5,.18,steel);
    p.box(0,55,1.84*s,1.26,.84,.05,white);
    for(let j=-3;j<=3;j++) p.box(0,55+j*.12,1.88*s,1.26,.06,.02,0xae2c39);
    p.box(-s*.32,55.18,1.9*s,.6,.44,.015,0x1c3455);
    p.box(0,47.5,1.84*s,1.06,2.8,.05,heavy?0xca602e:0x155682);
  }
  p.finish();
  return root;
}

function dragon(heavy) {
  const root=new T.Group(), p=parts(root);
  // Solar array on one half of the trunk, white radiators on the other.
  p.tube(0,61.78,0,1.99,1.99,4.4,white,64);
  for(let i=-9;i<=9;i++) {
    const a=i*.159;
    for(let j=0;j<5;j++) p.box(2*Math.sin(a),60.13+j*.8,2*Math.cos(a),.30,.765,.035,
      j%2 ? 0x1e344e : 0x202c41,a);
  }
  for(let j=0;j<4;j++) {
    const a=phi*(j+.5)/4;
    p.box(2.15*Math.sin(a),61.56,2.15*Math.cos(a),.12,3.95,.49,silver,a,-.08);
  }
  p.tube(0,64,0,2,2,.29,dark);
  p.tube(0,64.9,0,1.86,2,1.6,white);
  p.tube(0,66.45,0,1.32,1.86,1.5,white);
  p.tube(0,67.26,0,1.28,1.35,.17,dark);
  p.tube(0,67.72,0,.91,1.28,.78,white);
  p.tube(0,68.21,0,.44,.91,.2,silver);
  for(let j=0;j<4;j++) {
    const a=phi*(j+.5)/4,x=Math.sin(a),z=Math.cos(a);
    p.box(1.9*x,64.94,1.9*z,.68,1.62,.26,dark,a,-.12);
    for(const dy of [-.26,.26]) p.add(new T.SphereGeometry(.144,10,8)
      .translate(2.05*x,65+dy,2.05*z),steel);
    const angle=j*phi/4;
    p.box(1.69*Math.sin(angle),66.22,1.69*Math.cos(angle),1.01,.71,.12,dark,angle,-.34);
    p.box(1.75*Math.sin(angle),66.24,1.75*Math.cos(angle),.84,.52,.06,0x20435c,angle,-.34);
  }
  p.tube(0,63.72,0,2.022,2.022,.19,heavy?0xc85529:0x207da1);
  p.box(-1.88,65.53,0,.17,1.95,1.15,dark);
  p.box(-1.99,65.53,0,.08,1.78,1.03,silver);
  p.box(-2.04,65.97,0,.04,.52,.62,dark);
  p.box(-2.05,65.43,.32,.06,.06,.32,0xff9632);
  p.finish();
  return root;
}

function access(pad,parent) {
  const arm=new T.Group(), lift=new T.Group();
  arm.position.set(pad.tower.x-pad.x+pad.tower.width/2,pad.seatY-pad.baseY,0);
  lift.position.set(pad.entry.x-pad.x,pad.groundY-pad.baseY,pad.entry.z-pad.z);
  parent.add(arm,lift);
  const p=parts(arm), lamps=parts(arm,true), cage=parts(lift);
  p.box(6,-.18,0,12,.36,2.1,dark);
  p.box(6,2.55,0,12,.18,2.18,white);
  for(let s of [-1,1]) {
    p.box(6,.12,s*.97,12,.24,.1,0xe29d24);
    p.box(6,1.02,s*.97,12,.08,.08,white);
    for(let i=0;i<=12;i+=2) {
      p.box(i,1.25,s, .12,2.5,.12,white);
      if(i<12) p.box(i+1,1.25,s*1.03,.095,3.17,.085,steel,0,0,(i%4?1:-1)*.68);
    }
    cage.box(s*.86,.64,0,.065,1.28,.065,white);
    cage.box(0,1.06,s*.89,1.86,.07,.07,0xffb835);
    cage.box(s*.88,1.06,0,.07,.07,1.72,0xffb835);
  }
  for(let i=1;i<12;i+=2) lamps.box(i,2.44,0,.66,.05,.22,0xeaffff);
  cage.box(0,-.08,0,1.9,.16,1.9,steel);
  p.finish(); lamps.finish(); cage.finish();
  return { arm,lift };
}

export function launchSite(pad,scene) {
  const mission=MISSIONS[pad.id], root=new T.Group();
  root.position.set(pad.x,pad.baseY,pad.z);
  root.rotation.y=pad.heading;
  const vehicle=new T.Group();
  const first=core(false,mission.heavy), second=upperStage(mission.heavy), ship=dragon(mission.heavy);
  const sides=[];
  if(mission.heavy) {
    const booster=core(true,true);
    for(const s of [-1,1]) {
      const body=s===1?booster:booster.clone();
      body.position.x=s*4.05;
      sides.push(body);
      const p=parts(body);
      for(const y of [5,36]) p.box(-s*2,y,0,.44,.56,.58,dark);
      p.finish();
    }
  }
  vehicle.add(first,second,ship,...sides);
  root.add(vehicle);
  scene.add(root);
  return {pad,root,vehicle,first,second,ship,sides,mission,...access(pad,root)};
}
