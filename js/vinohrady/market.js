import { K, hash2 } from '../landmarkskit.js';
import { basilica, pavingHeight } from './plan.js';
import { block, panel } from './masonry.js';
import { rod } from '../brno-centrum/detail.js';
import { board } from './lettering.js';

// The 2026 market ran from 21 March. Re-use that lead time (15 days
// before Easter Sunday) in other years as an approximation.
function easter(year) {
  const a=year%19, b=Math.floor(year/100), c=year%100;
  const h=(19*a+b-Math.floor(b/4)-Math.floor((b-Math.floor((b+8)/25)+1)/3)+15)%30;
  const l=(32+2*(b%4)+2*Math.floor(c/4)-h-c%4)%7;
  const n=h+l-7*Math.floor((a+11*h+22*l)/451)+114;
  return Date.UTC(year,Math.floor(n/31)-1,n%31+1);
}

// Manual weather/season overrides are previews and take precedence over
// the real calendar. Automatic dates use Prague civil time, even overseas.
let calendar;
export function eventAt(ms,settings) {
  if(settings?.season==='winter')return 'advent';
  if(settings?.season==='spring')return 'easter';
  if(settings?.season && settings.season!=='auto')return null;
  calendar??=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Prague',year:'numeric',month:'2-digit',day:'2-digit'});
  const [year,month,day]=calendar.format(ms).split('-').map(Number);
  if(month===11 && day>=20 || month===12 && day<=24)return 'advent';
  const days=(Date.UTC(year,month-1,day)-easter(year))/86400000;
  return days>=-15 && days<=1 ? 'easter' : null;
}

// A smaller number of huts leaves space for the actual four diagonal
// pedestrian routes, the western approach and the view through to the rose.
export const stalls=[];
for (const s of [-1,1]) {
  for (const v of [31.15,34.49,37.83,41.17,44.51]) stalls.push([s*18.78,v,-s*Math.PI/2]);
  for (const u of [4.1,7.6]) stalls.push([u*s,19.65,0],[u*s,51.58,Math.PI]);
}
export const treeAt=[-6.82,39.12];
const pine=0x284735, gold=0xffce70, fir=0x345944;
function bauble(k,p,r,c,light=0) {
  const [x,y,z]=p;
  k.set(c,K.metal).gl=light;
  k.lathe(x,z,[[0,y-r],[r,y],[0,y+r]],5);
}

function hut(F,index,advent) {
  const wood=index%3===0?0x794732:0x69412c;
  const paint=advent?[0x782424,0x263e34,0x963b31]:[0xa35731,0xc2833a,0x437259];
  const trim=paint[index%3], light=advent?0xb1382b:0xecba4c;
  const k=F.k;
  block(F,0,0,-.27,2.98,2.33,1.18,wood,K.slats);
  block(F,0,-1.05,.86,2.98,.17,1.56,0x583524,K.wood);
  for(const s of [-1,1]) {
    block(F,1.38*s,0,.91,.17,2.25,1.45,wood,K.slats);
    block(F,1.39*s,1.11,.88,.15,.15,1.54,trim,K.wood);
  }
  block(F,0,1.05,.9,3.06,.68,.11,0xac7747,K.wood);
  block(F,0,0,2.18,3.02,2.4,.15,trim,K.wood);
  k.set(trim,K.wood);
  F.roof(-1.54,1.54,-1.24,1.43,2.31,3.18,{alongV:true,over:.088,gableHex:wood,gableKind:K.wood});
  k.set(0xddb07a,K.wood);
  for(const s of [-1,1]) F.slab([[0,3.26],[1.68*s,2.31],[1.68*s,2.15],[0,3.1]],1.37,1.54);
  if(advent) {
    block(F,0,-1.22,2.1,3.07,.2,.17,fir,K.wood);
    for(let i=-3;i<=3;i++)bauble(k,F.P(i*.45,-1.32,2.1),.072,gold,.91);
  }
  panel(F,0,1.46,2.33,2,.29,trim,K.wood);
  for(const s of [-1,1]) {
    block(F,0,-.78,1.39+s*.247,2.68,.37,.09,0xb07c51,K.wood);
    for(let i=0;i<6;i++) {
      const x=-1.05+i*.409;
      panel(F,x,-.7,1.43+s*.247,.28,.24,i%2?0xa57e4a:0xc79557,K.wood,.095);
    }
  }
  panel(F,0,-.854,1.96,2.42,.09,0xffd18c,K.metal,.87);
  for(let i=-2;i<=2;i++) {
    const x=i*.49;
    block(F,x,1.04,1.01,.44,.47,.108,0xa06b40,K.wood);
    bauble(k,F.P(x,1.02,1.17),.16,[gold,light,0xc78458,0x84608c,0x73905b][(i+index+2)%5]);
  }
  for(const s of [-1,1])bauble(k,F.P(s*1.14,1.1,2.03),.114,gold,.78);
  bauble(k,F.P(0,1.52,2.84),.19,gold,.32);
}

function firTree(F) {
  const k=F.k;
  block(F,0,0,-.21,2.03,1.95,.74,0x784329,K.slats);
  block(F,0,0,.33,.41,.42,2.15,0x553321,K.wood);
  for(let j=0;j<7;j++) {
    const r=2.38-j*.286,y=.82+j*1.03;
    k.set(j%2?fir:pine);
    k.lathe(F.ox,F.oz,[[0,F.y+y],[r,F.y+y+.24],[r*.67,F.y+y+.78],[.03,F.y+y+2.32]],13,j*.9);
    for(let i=0;i<14-j;i++) {
      const a=i*Math.PI*2/(14-j)+j*.34;
      bauble(k,F.P(.95*r*Math.sin(a),.95*r*Math.cos(a),y+.38),.093,i%2?gold:0xca402a,i%2?.93:.22);
    }
  }
  k.set(gold,K.metal).gl=1;
  for(let i=0;i<2;i++) {
    const pts=Array.from({length:10},(_,j)=>{
      const r=j%2?.24:.57,a=j*Math.PI/5;
      return [r*Math.sin(a),9.78+r*Math.cos(a)];
    });
    F.sub(0,0,0,i*Math.PI/2).slab(pts,-.038,.038);
  }
}

function birch(F) {
  const k=F.k;
  block(F,0,0,-.24,1.96,1.91,.73,0x92704b,K.slats);
  block(F,0,0,.37,.22,.21,5.86,0xdedacc);
  for(let i=0;i<16;i++) {
    const a=2.4*i,r=1.89-i*.088,y=2.73+i*.235;
    const end=F.P(r*Math.sin(a),r*Math.cos(a),y+1.16);
    k.set(0xb7af92,K.wood);
    rod(k,F.P(0,0,y-.89),end,.057,.024,5);
    for(const s of [-1,1]) {
      const tx=end[0]+s*.31*Math.cos(a),tz=end[2]+s*.31*Math.sin(a),ty=end[1]+s*.18;
      k.set(s<0?0x7d983e:0xa7ba57);
      k.lathe(tx,tz,[[0,ty-.36],[.43,ty-.12],[.36,ty+.25],[0,ty+.51]],6,a);
      if(i%2===0) {
        k.set(s<0?0xffbe48:0xca5c48,K.wood);
        rod(k,[tx,ty,tz],[tx+s*.11,ty-.85,tz+.04],.035,.037,4);
      }
    }
    k.set([0xecbe30,0xda492f,0x668baf][i%3],K.metal);
    k.lathe(end[0],end[2],[[0,end[1]-.8],[.16,end[1]-.66],[.12,end[1]-.48],[0,end[1]-.36]],7);
  }
}

export function fair(k,event,close) {
  const F=basilica(k);
  k.ao=false;
  k.floodFn=()=>.27;
  for(const [i,[u,v,turn]] of stalls.entries()) {
    const S=F.sub(u,v,k.rel(...F.xz(u,v))+pavingHeight,turn);
    hut(S,i,event==='advent');
    if(close)board(S,i,event==='advent');
  }
  const tree=F.sub(...treeAt,k.rel(...F.xz(...treeAt))+pavingHeight);
  if(event==='advent') firTree(tree);
  else birch(tree);
}

// Only the closest Ultra view carries individual wares and festoons.
export function wares(k,event) {
  const F=basilica(k);
  for(const [i,[u,v,turn]] of stalls.entries()) {
    const S=F.sub(u,v,k.rel(...F.xz(u,v))+pavingHeight,turn);
    for(let j=-5;j<=5;j++) {
      bauble(k,S.P(j*.238,1.36,2.02+.006*j*j),.051,gold,.97);
      const colour=[0xe7a23b,0xbb6154,0x9d6943,0xf5ebd7][(i+j+5)%4];
      const y=S.y+1.68;
      k.set(colour,K.metal);
      k.lathe(...S.xz(j*.221,-.557),[[.083,y],[.084,y+.178],[.043,y+.215],[0,y+.25]],5);
    }
    const colours=event==='easter'?[0xcc4445,0xf1ad40,0x746bb2]:[0x8b3126,0xc2a053,0x6a8e54];
    for(let j=0;j<10;j++)bauble(k,S.P(j*.24-1.09,1.28,1.15+.09*hash2(i,j)),.094,colours[j%3]);
  }
}
