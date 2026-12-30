import { DoubleSide, Mesh, MeshStandardMaterial } from 'three';
import { Batch, paint, pos, shift } from '../brozanska-ultra/gardens/geometry.js';
import { rng } from '../seeded.js';

export function solid(batch) {
  const mesh=new Mesh(batch.finish(),new MeshStandardMaterial({
    vertexColors:true, roughness:.84, side:DoubleSide,
  }));
  mesh.receiveShadow=mesh.castShadow=true;
  return mesh;
}

const oak=paint(0xbc8854), walnut=paint(0x653a22), steel=paint(0x43505a);
const brass=paint(0xd5a052), black=paint(0x272428), edge=paint(0x979e99);

// The local origin stays on the rubber ferrule or the cutting edge.
// Long handles pivot around it, with both hands anchored on the shaft.
export function implement(kind, length) {
  const b=new Batch(), at=(y,z=0)=>pos(0,y,z);
  if (!kind) {
    b.rod(at(0),at(.038),.019,.015,black,12,true);
    b.rod(at(.035),at(length),.011,.016,walnut,12,true);
    for (const y of [.04,length-.045]) b.rod(at(y),at(y+.012),.0165,.0165,brass,12);
    b.rod(at(length,-.063),at(length,.069),.018,.016,walnut,12,true);
    b.rod(at(length,-.06),at(length-.03,-.078),.018,.011,walnut,12,true);
    b.rod(at(length-.024),at(length-.002,.043),.016,.015,walnut,10);
  } else {
    const rake=kind===2;
    b.rod(at(.085),at(length),.016,.018,oak,12,true);
    b.rod(at(.075),at(.21),.021,.018,steel,10,true);
    b.rod(at(.206),at(.216),.019,.019,edge,10);
    b.rod(at(length-.018),at(length+.006),.019,.018,walnut,12,true);
    if (rake) {
      b.box(at(.086),.374,.026,.025,steel);
      for (const x of [-.157,.157]) b.rod(at(.235),pos(x,.084,0),.005,.006,steel);
      for (let i=-6;i<=6;i++) {
        const x=i*.029;
        b.rod(pos(x,.087,0),pos(x,.018,.032),.006,.004,steel);
        b.rod(pos(x,.018,.032),pos(x,0,.033),.004,.003,edge);
      }
    } else {
      b.rod(at(.09),at(.082,.043),.021,.014,steel,10);
      b.slab(pos(-.055,.099,.042),pos(.055,.099,.042),pos(.084,.009,.118),
        pos(-.084,.009,.118),.006,steel);
      b.box(at(.005,.118),.171,.01,.014,edge);
    }
  }
  return solid(b);
}

export const soilHeight=.103;
const corners=[[-.98,-.9],[.98,-.9],[.98,.01],[-.98,.01]];

// The loose ridge travels with the cutting edge and crumbles back
// into the row once the pull ends. Batch it separately from the tool
// so it can settle vertically instead of riding up the handle.
export function looseEarth(kind) {
  const b=new Batch(), random=rng(kind), rake=kind===2;
  for (let i=0;i<32;i++) {
    const r=.009+random()*(rake ? .013 : .022);
    const base=pos((random()-.5)*(rake ? .34 : .145),-.006,random()*.048);
    b.rod(base,shift(base,.004,r*(1+random()),.005),r,r*.53,
      paint(0x75462c,.52+random()*.72),5,true);
  }
  return solid(b);
}

function lettuce(b,p,random,scale) {
  for (let j=0;j<12;j++) {
    const a=2.4*j, s=Math.sin(a), c=Math.cos(a);
    const k=scale*(.86+.25*random()), length=k*(.138-.007*j);
    const leaf=(u,v,h)=>shift(p,u*c-v*s,h,u*s+v*c);
    const l=leaf(length*.67,-.047*k,k*(.074+.006*j));
    const r=leaf(length*.67,.047*k,k*(.068+.006*j));
    const tip=leaf(length,0,k*(.049+.01*j));
    const mid=leaf(length*.69,0,k*(.057+.005*j));
    const tone=paint(j<6?0x4e762e:0x8cad39,.74+random()*.38);
    b.face(p,l,tip,mid,tone);
    b.face(p,mid,tip,r,tone,.83);
    b.rod(p,mid,.004,.002,paint(0xb9c872),4);
  }
}

// One batch for rough soil, furrows, weathered boards and the planted rows.
// The centre strip is left open for the hoe or the rake.
export function vegetableBed({seed,kind},height) {
  const b=new Batch(), random=rng(seed);
  const at=(x,z,h=soilHeight)=>pos(x,height(x,z)+h,z);
  const frame=corners.map(([x,z])=>at(x,z));
  b.slab(...frame.slice().reverse(),.15,paint(0x60412d));
  for (let i=0;i<4;i++) {
    const a=frame.at(i-1), p=frame[i];
    b.beam(shift(a,0,-.045,0),shift(p,0,-.045,0),.034,.118,paint(0x886141));
    b.box(shift(p,0,-.037,0),.056,.18,.056,walnut);
    b.rod(shift(p,0,.052,0),shift(p,0,.055,0),.005,.005,steel);
  }
  for (let i=0;i<13;i++) {
    const x=(i-6)*.148;
    b.beam(at(x,-.87,.097),at(x,-.018,.097),.145,.019,paint(0x62402a,.75+random()*.36),.94);
  }
  for (let i=0;i<185;i++) {
    const x=(random()-.5)*1.84,z=-.84+random()*.79, r=.011+random()*.029;
    b.rod(at(x,z,.098),at(x+.009,z,.106+r*.42),r,r*.48,paint(0x795239,.58+random()*.61),5,true);
  }
  for (const side of [-1,1]) for (let row=0;row<2;row++) for (let i=0;i<3;i++) {
    const p=at(side*(.53+.265*row+random()*.035),-.725+.262*i+random()*.024);
    lettuce(b,p,random,.72+random()*.39);
  }
  if (!kind) for (let i=0;i<5;i++) {
    const base=at((i-2)*.185,-.59);
    const tip=shift(base,random()*.05,.32+random()*.16,.015);
    b.rod(base,tip,.005,.003,paint(0x446224));
    for (let j=0;j<7;j++) {
      const p=base.clone().lerp(tip,.22+j*.1), x=(j%2?1:-1)*.075;
      b.face(p,shift(p,x*.6,.046,-.034),shift(p,x,.032,.02),shift(p,x*.45,.022,.038),paint(0x638433));
      if (j%3===0) {
        const q=shift(p,x*.47,-.025,0), tone=paint(j===6?0xe88524:0xbd3920);
        b.rod(q,shift(q,0,.029,0),.031,.016,tone,8,true);
        b.rod(shift(q,0,-.026,0),q,.014,.031,tone,8,true);
      }
    }
  }
  return solid(b);
}
