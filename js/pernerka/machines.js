import { BASE } from './plan.js';

const glass=0x203949, black=0x282728, rim=0x73787b, silver=0xd4d8d0;
const orange=0xffac0c, red=0xe22919, white=0xf3efe7;
const sides=[-1,1];

function excavator(k,x,z,y,angle,high) {
  k.at(x,z,angle,y);
  for(const i of sides) {
    const d=i*1.35;
    k.box(0,.63,d,5.63,1.12,.87,black);
    for(let n=-2;n<=2;n++) k.tube(n,.62,d,n,.62,d+i*.47,.88,0x53504a);
    for(let j=0;j<20;j++) k.box(j*.29-2.74,.61,d+i*.42,.067,1.14,.11,0x423e37,true);
  }
  k.box(0,.96,0,3.8,.78,2.1,black);
  k.at(x,z,angle+(high ? -.055 : .41),y);
  k.box(-.67,1.74,0,5.15,.85,3.44,orange);
  k.box(-2.01,2.59,0,2.53,1.07,3.39,orange);
  k.box(-2.7,2.44,0,1.23,.58,3.46,black);
  k.box(-1.32,3.48,-.9,.18,1,.19,black,true);
  for(let n=0;n<6;n++) k.box(-1.97+n*.16,2.68,1.71,.075,.55,.09,black,true);
  k.box(.63,2.93,1.07,2.07,2.3,1.33,black);
  k.box(.62,3.29,1.07,2.15,1.4,1.38,glass);
  k.box(.64,4,1.07,2.29,.17,1.57,orange);
  k.box(1.05,4.23,1.04,.21,.32,.2,red,true);
  for(const i of sides) k.box(.62+i*.96,3.21,1.76,.11,1.39,.086,black,true);
  const a=high ? 3.42 : 4.82, b=high ? 7.79 : 5.86;
  const u=high ? 6.94 : 8.44,v=high ? 8.03 : 5.44;
  const f=high ? 9.1 : 7.38,h=high ? 4.77 : 1.24;
  const arm=(x,y,X,Y,r,col=orange)=>k.rod(x,y,0,X,Y,0,r,col,false,r*.87);
  arm(.58,2,a,b,1.04); arm(a,b,u,v,.86);
  arm(u-.33,v+.74,f,h,.66);
  for(const i of sides) {
    k.tube(1.7,2,i*.49,(a+1.7)/2,(b+2)/2,i*.49,.27,black);
    k.tube((a+1.7)/2,(b+2)/2,i*.49,a,b,i*.49,.17,silver);
  }
  arm(a,b+.55,u-.28,v+.72,.22,black);
  arm(u+.22,v,f+.53,h,.17,silver);
  for(const [m,n] of [[a,b],[u,v],[f,h]]) k.tube(m,n,-.49,m,n,.49,.42,black);
  k.box(f+.05,h-.45,0,1.12,1,1.88,0x59412c);
  k.box(f-.42,h-.91,0,1.89,.32,1.99,0x423935);
  for(let n=-2;n<=2;n++) k.box(f-1.42,h-.92,n*.42,.4,.18,.16,rim,true);
}

function truck(k,x,z,y,angle,col) {
  k.at(x,z,angle,y);
  k.box(0,1.03,0,9.23,.68,2.4,black);
  for(const i of sides) for(const u of [-3.6,-2.16,1.69,3.56]) {
    k.tube(u,.68,i*.88,u,.68,i*1.43,1.34,black);
    k.tube(u,.68,i*1.44,u,.68,i*1.48,.78,rim);
    k.tube(u,.68,i*1.48,u,.68,i*1.52,.41,black);
  }
  k.box(3.41,2.06,0,2.46,1.73,2.55,col);
  k.box(3.56,2.95,0,2.24,1.07,2.59,glass);
  k.box(3.46,3.56,0,2.58,.22,2.68,col);
  k.box(4.66,1.77,0,.1,1.11,1.99,black);
  for(let n=0;n<5;n++) k.box(4.73,1.39+n*.18,0,.044,.052,1.87,rim,true);
  k.box(4.69,.99,0,.21,.31,2.52,0x44464a,true);
  k.box(4.81,1,0,.045,.14,.53,white,true);
  k.box(4.7,3.47,0,.24,.14,2.68,black,true);
  for(const i of sides) {
    k.box(3.43,2.92,i*1.3,.09,1.09,.08,col,true);
    k.box(4.62,2.95,i*1.27,.15,1.05,.14,col,true);
    k.box(2.82,2.16,i*1.31,.31,.095,.07,black,true);
    k.box(4.4,3.1,i*1.4,.09,.08,.42,black,true);
    k.box(4.7,1.46,i*1.13,.14,.14,.25,orange,true);
    k.box(0,1.22,i*1.28,1.97,.41,.17,silver,true);
    k.box(-2.87,1.37,i*1.28,3.18,.16,.29,black,true);
    k.box(-4.65,.91,i*.98,.12,.17,.37,red,true);
    k.box(4.63,1.13,1.1*i,.19,.28,.37,white,true);
    k.box(4.48,2.89,i*1.49,.21,.48,.31,black,true);
    k.box(3.38,3.79,i*.93,.24,.21,.26,orange,true);
  }
}

function tipper(k,x,z,y,angle,col) {
  truck(k,x,z,y,angle,col);
  k.box(-1.46,2.11,0,6.1,1.66,2.66,col);
  k.box(-1.47,2.91,0,5.74,.13,2.38,0x7d5236);
  k.box(-1.76,3.17,0,4,.57,2,0x8e674a,true,'heap');
  k.box(1.62,2.56,0,.18,2.08,2.7,col);
  for(const i of sides) for(let m=0;m<7;m++) k.box(-4.42+m*.98,2.16,i*1.37,.11,1.57,.14,0xb97316,true);
}

function pump(k) {
  truck(k,59,-199,0,0,white);
  k.box(-1.38,1.81,0,6.16,1.15,2.63,red);
  for(const x of [-3.7,1.5]) for(const i of sides) {
    k.rod(x,1.69,0,x,1.21,i*4,.42,white);
    k.box(x,.83,i*4,.46,1.63,.43,red);
    k.box(x,.07,i*4,.95,.12,.87,black);
  }
  k.at(60,-199,-Math.PI/2);
  const joints=[[0,2.1],[5,18],[19,20],[30,13],[37,8.5]];
  for(let j=1;j<joints.length;j++) {
    const [x,y]=joints[j-1], [u,v]=joints[j];
    k.rod(x,y,0,u,v,0,.85-j*.088,red);
    k.rod(x,y,.49,u,v,.49,.185,steelPipe);
    k.tube(x,y,-.55,x,y,.55,.82,red);
    k.tube(x,y,-.59,x,y,.59,.42,black);
    k.rod(x,y-.51,-.39,x*.69+u*.31,y*.69+v*.31,-.39,.19,black,true);
  }
  k.rod(37,8.5,.49,37,-3.96,.49,.27,black);
}

const steelPipe=0x813622;
function mixer(k) {
  truck(k,47,-199,0,Math.PI,white);
  // Tapered drum and the delivery chute pointing into the pump hopper
  k.tube(1.6,2.46,0,.63,2.56,0,2.03,white);
  k.tube(.7,2.55,0,-1.89,2.86,0,2.63,white);
  k.tube(-.24,2.65,0,-.96,2.751,0,2.68,0x2669a4);
  k.tube(-1.89,2.86,0,-2.71,2.98,0,2.27,white);
  k.tube(-2.71,2.98,0,-3.22,3.03,0,1.72,0x2669a4);
  k.tube(-3.22,3.03,0,-4,3.14,0,1.24,white);
  k.rod(-4,2.96,0,-7.41,1.69,0,.41,rim);
}

export function machines(k) {
  pump(k);
  mixer(k);
  excavator(k,10,-199,0,Math.PI,true);
  tipper(k,-1,-199,0,Math.PI,orange);
  excavator(k,154,-286,BASE-.16,2.94,false);
  excavator(k,-46,-304,BASE-.16,Math.PI*.245,false);
  excavator(k,165,-329,0,Math.PI,true);
  tipper(k,154,-328,0,Math.PI,orange);
  tipper(k,109,-209,0,-.36,red);
  tipper(k,138,-233,0,Math.PI/2,orange);
  excavator(k,29,-214,BASE+2.1,Math.PI,false);
}
