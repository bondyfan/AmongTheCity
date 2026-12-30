import { CylinderGeometry } from 'three';
import { F, finish, FRONT, REAR, LENGTH, CENTRE, sides } from './trailer-body.js';

const tank = finish(0xd8dfe4,.216,.83), rim = finish(0x8795a1,.28,.84);
const axis = 2.49, radius = 1.17, start = FRONT+.54, end = REAR-.67;
const steps = 32, delta = 2*Math.PI/steps;

export function tanker({d,box,beam,face,close}) {
  // A single smooth run through both dished ends and the cylinder. Joining
  // the last segment to the first keeps the highlight continuous at the seam.
  function shell(rows,mat) {
    let prev;
    for (const [z,r] of rows) {
      const row=[];
      for(let j=0;j<steps;j++) row.push(d.v(r*Math.cos(j*delta),axis+r*Math.sin(j*delta),z,null,mat));
      if(prev) for(let j=0;j<steps;j++){
        const k=(j+1)%steps, a=(j+.5)*delta;
        d.quad(prev[j],row[j],row[k],prev[k],Math.cos(a),Math.sin(a),0);
      }
      prev=row;
    }
  }
  shell([[start-.43,.02],[start-.403,.49],[start-.329,.89],[start-.205,1.094],
    [start,radius],[end,radius],[end+.205,1.094],[end+.329,.89],[end+.403,.49],[end+.43,.02]],tank);
  for(const z of [start-.43,end+.43]) box(rim,.067,.067,.017,0,axis,z);
  for (const z of [start,start+3.1,start+6.2,start+9.3,end]) {
    shell([[z-.036,1.168],[z-.028,1.191],[z+.028,1.191],[z+.036,1.168]],rim);
  }
  // Twin pinstripes follow the curvature. End points lie on the same
  // meridians as the barrel wall so the paint never cuts through a facet.
  for (const s of sides) {
    for(const [mat,lo,hi] of [[F.red,-delta,.0],[F.red,0,delta],[F.yellow,-1.47*delta,-1.25*delta]]){
      const point=(a,z)=>[s*1.182*Math.cos(a),axis+1.182*Math.sin(a),z];
      face(mat,s,0,0,[point(lo,start),point(hi,start),point(hi,end),point(lo,end)]);
    }
    box(F.steel,.21,.15,LENGTH,s*.65,1.265,CENTRE);
    box(F.satin,.11,.14,LENGTH,s*1.21,1.207,CENTRE);
    for(const z of [.12,3.8,7.44,11.02]) box(F.steel,.32,.49,.21,s*.687,1.512,z);
    box(F.red,.055,.04,LENGTH-.28,s*1.244,1.249,CENTRE);
  }
  // Centre access covers and a passenger-side catwalk with a folded rail.
  for(const z of [1.32,4.2,7.15,10.06]){
    for (const [r,y,h,mat] of [[.33,3.7,.134,F.steel],[.38,3.794,.054,F.satin]]) {
      d.add(new CylinderGeometry(r,r,h,12).translate(0,y,z),mat);
    }
    close(()=>box(F.dark,.24,.046,.057,0,3.832,z));
  }
  box(F.hub,.48,.057,11.62,.657,3.59,5.9);
  box(F.satin,.046,.046,11.63,.88,3.865,5.9);
  for(let i=0;i<6;i++) {
    const z=.14+i*2.3;
    beam(F.hub,.88,3.24,z,3.89,z,.041);
    close(()=>box(rim,.45,.05,.101,.657,3.53,z));
  }
  close(()=>{
    for(let i=0;i<27;i++) box(F.steel,.39,.009,.038,.655,3.62,.28+i*.427);
    for(const s of sides) {
      box(F.steel,.29,.46,1.56,s*.89,.84,3.75);
      box(F.hub,.035,.344,1.38,s*1.04,.84,3.75);
      box(F.dark,.055,.06,.24,s*1.061,.921,3.75);
      d.add(new CylinderGeometry(.093,.093,3.3,10).rotateX(Math.PI/2).translate(s*.91,.85,6.34),rim);
      for (const z of [4.76,6.25,7.92]) box(F.steel,.2,.26,.061,s*.91,.908,z);
    }
  });
  // Rear ladder, unloading valve and framed danger placards.
  for (const x of [.41,.84]) {
    box(F.satin,.045,2.4,.046,x,2.53,REAR-.099);
    beam(F.satin,x,3.46,REAR-.099,3.62,end-.07,.043);
  }
  for(let i=0;i<8;i++) box(F.steel,.475,.035,.061,.625,1.53+i*.276,REAR-.099);
  box(F.dark,.39,.305,.088,-.435,1.685,REAR-.246);
  box(F.yellow,.352,.267,.016,-.435,1.685,REAR-.198);
  box(F.dark,.358,.022,.021,-.435,1.685,REAR-.19);
  for(const [r,mat,z] of [[.245,F.white,REAR-.19],[.208,F.red,REAR-.184]]){
    face(mat,0,0,1,[[-.44-r,2.5,z],[-.44,2.5+r,z],[-.44+r,2.5,z],[-.44,2.5-r,z]]);
  }
  close(()=>{
    box(F.steel,.125,.36,.33,0,1.47,REAR-.27);
    d.add(new CylinderGeometry(.12,.12,.32,10).rotateX(Math.PI/2).translate(0,1.505,REAR-.14),rim);
    box(F.red,.255,.041,.045,0,1.666,REAR-.109);
    box(F.hub,.058,.61,.29,-.44,1.513,REAR-.346);
    face(F.white,0,0,1,[[-.52,2.46,REAR-.18],[-.507,2.55,REAR-.18],[-.433,2.637,REAR-.18],
      [-.362,2.477,REAR-.18],[-.432,2.42,REAR-.18]]);
  });
}
