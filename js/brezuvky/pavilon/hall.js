import { SUITE, LEVEL } from './layout.js';
import { RUG, METAL, OAK, LINEN, SIGN, TILE, MIRROR, LIT } from './materials.js';
import { wall, wood, frame, gold, tree, lamp, picture, windowZ, bed, bath, desk } from './fittings.js';
import { staircase } from './rooms.js';

function passage(b) {
  const {box,obstacle}=b;
  box(34.375,-.024,9.35,12.55,.048,2.4,0x985e43,TILE);
  box(34.375,.003,9.35,12.55,.013,1.91,0x156443,RUG);
  box(35.02,.002,8.52,1.84,.01,.74,0x156443,RUG);
  box(28.57,2.619,9.35,.94,.138,2.4,wall);
  box(34.86,3.206,9.35,11.58,.112,2.4,wall);
  for(const z of [8.44,10.26])box(34.375,.012,z,12.54,.005,.038,0x86a737,RUG);
  for(const x of [29.9,32.5,37.4,39.62]) {
    for(const s of [-1,1]) {
      const z=9.35+s*1.163;
      box(x,1.565,z,2.07,3.13,.052,wall);
      windowZ(b,x,1.727,z-s*.042,-s);
      box(x,.516,z-s*.106,1.27,.55,.16,0xe6ddd3,METAL);
      for(let j=-9;j<=9;j++)box(x+j*.065,.516,z-s*.2,.04,.5,.031,0xf5ebdf);
    }
  }
  for(const [x,w,s] of [[31.54,4.92,-1],[38.325,4.65,-1],[34.865,11.57,1]]) {
    box(x,1.569,9.35+s*1.185,w,3.14,.02,wall);
    box(x,.065,9.35+s*1.135,w,.13,.06,wood,OAK);
  }
  for(const [x,z] of [[31.18,8.53],[33.65,10.18],[36.47,8.5],[38.61,10.18]]) {
    tree(b,x,0,z,1.02);
    obstacle(x,z,.37,.38,0,1.33);
  }
  for(const x of [30.44,33.18,36.3,39.29])lamp(b,x,3.15,9.35);
  for(const x of [29.35,40.46]) {
    for(const z of [8.225,10.477])box(x,1.31,z,.165,2.62,.135,frame,OAK);
    box(x,2.849,9.35,.165,.58,2.39,frame,OAK);
    box(x-.094,2.832,9.35,.04,.348,1.31,gold,x<30?SIGN+14:SIGN+10);
    box(x+.094,2.832,9.35,.04,.348,1.31,gold,SIGN+13);
  }
  box(35,2.79,8.208,1.12,.311,.083,gold,SIGN+15);
  b.sun(35,1.4,8.16,.93,.12);
}

export function makeHall(batch) {
  const b=batch.zone(0,'Spojovací chodba a schodiště');
  const {box,block,obstacle}=b;
  passage(b);
  box(47.25,-.024,3.4,2.2,.048,29.2,0x155345,RUG);
  box(43.4,-.024,10.125,5.5,.048,3.95,0x155345,RUG);
  box(47.25,3.225,3.4,2.2,.15,29.2,wall);
  box(43.4,3.225,9.35,5.5,.15,2.4,wall);
  for(const x of [41.39,44.72])lamp(b,x,3.15,9.36);
  for(let i=0;i<9;i++)lamp(b,47.25,3.15,-9.6+i*3.23);
  for(const [z,s] of [[-11.164,1],[17.966,-1]]) {
    box(47.25,1.573,z,2.32,3.146,.052,wall);
    windowZ(b,47.25,1.65,z+s*.038,s);
    tree(b,46.549,0,z+s*.52,.821);
    obstacle(46.549,z+s*.52,.483,.484,0,1.67);
  }
  for(const [z,kind] of [[7.99,11],[10.61,12]]) {
    box(47.25,2.93,z,2.2,.406,.149,wall);
    box(47.25,2.921,z,1.36,.32,.182,gold,SIGN+kind);
  }
  for(const [x,z] of [[41.18,8.55],[45.76,8.54],[47.948,10.912]]) {
    tree(b,x,0,z,.89);
    obstacle(x,z,.36,.38,0,1.38);
  }
  // An independent stair rises from the passage to the attic suite.
  staircase(b,SUITE,SUITE.z0+.055,SUITE.z1-.045,true);
  b.rake(40.65,42.55,10.592,.084,3.08,5.152,6.17,wall);
  block(44.316,4.64,10.592,3.532,3.12,.084,wall);
  block(47.17,4.64,10.592,2.26,3.12,.084,wall);
  block(48.327,4.63,11.375,.107,3.12,1.54,wall);
  box(47.075,LEVEL-.085,11.28,2.55,.17,1.48,wall);
  box(47.075,LEVEL-.003,11.28,2.55,.018,1.48,0x155345,RUG);
  obstacle(47.075,11.37,2.55,1.62,3.15,LEVEL);
  box(45.35,6.108,11.32,5.98,.14,1.65,wall);
  box(41.55,5.578,11.32,2.12,.13,1.65,wall,0,[0,0,.49]);
  box(40.704,2.54,11.33,.092,5.075,1.54,wall);
  box(42.844,1.62,10.635,1.13,.33,.079,gold,SIGN+9);
  box(42.875,1.63,10.689,.18,.19,.085,frame,METAL);
  picture(b,44.34,4.813,12.004,1.11,-1);
  for(const x of [43.76,46.936])lamp(b,x,6.04,11.37);
  b.finish();
}

function tub({box,put,rod,obstacle,light},x,y,z) {
  box(x,y+.159,z,2.59,.318,1.78,0xe3ccaa,TILE);
  box(x,y+.45,z+.114,2.45,.471,1.52,0xf4e4c6,TILE);
  box(x,y+1.549,z+.859,2.63,3.09,.102,0xf4e4c6,TILE);
  box(x,y+1.92,z+.785,2.31,1.74,.07,0xbe9c74,METAL);
  box(x,y+1.92,z+.727,2.16,1.615,.065,0xbecad1,MIRROR);
  put('ball',x,y+.692,z+.08,2.08,.152,1.18,0x57322f,MIRROR);
  put('ring',x,y+.77,z+.08,2.26,1.258,.939,0x88564a,METAL,[Math.PI/2,0,0]);
  rod(x-.79,y+.664,z+.61,x-.79,y+.995,z+.61,.063,gold,METAL);
  rod(x-.79,y+.995,z+.61,x-.65,y+.995,z+.415,.057,gold,METAL);
  for(const s of [-1,1]) {
    put('ball',x+s*.987,y+2.641,z+.611,.208,.214,.218,0xffd798,LIT);
    light(x+s*.987,y+2.641,z+.611,.81);
  }
  obstacle(x,z,2.57,1.741,y,y+.82);
}

export function makeSuite(batch) {
  const b=batch.zone(10,'Apartmá pod jižním štítem');
  const {box,block,obstacle}=b;
  const y=LEVEL;
  box(47.25,y-.022,15.01,13.2,.044,5.98,0x40516a,RUG);
  box(47.25,6.165,15.01,9.1,.145,5.98,wall);
  for(const s of [-1,1]) {
    box(47.25+s*5.56,5.587,15.01,2.37,.153,5.98,wall,0,[0,0,-s*.49]);
    block(47.25+s*6.49,4.229,15.01,.22,1.824,5.98,wall);
    const x=47.25+s*5.55;
    for(const z of [12.079,17.933]) {
      b.rake(x-1.05,x+1.05,z,.12,y,5.654+s*.539,5.654-s*.539,wall);
    }
  }
  box(47.25,4.736,17.933,9,2.854,.125,wall);
  for(const [a,end] of [[42.75,46.48],[47.86,51.75]]) {
    block((a+end)/2,4.727,12.079,end-a,2.842,.11,wall);
  }
  box(47.17,5.827,12.079,1.38,.644,.11,wall);
  box(43.239,3.239,12.083,5.19,.176,.139,wall);
  for(const x of [46.51,47.83])box(x,4.432,12.079,.088,2.244,.2,frame,OAK);
  box(47.17,5.516,12.079,1.38,.072,.2,frame,OAK);
  box(47.17,5.799,12.006,1.158,.315,.046,gold,SIGN+9);
  for(const x of [43.45,47.26,51.1])windowZ(b,x,4.31,17.831,-1);
  block(44.249,4.724,13.394,.096,2.81,2.625,wall);
  block(42.14,4.592,13.394,.096,2.55,2.625,wall);
  for(const x of [42.407,44.058])block(x,4.724,14.688,.476,2.81,.089,wall);
  box(43.238,5.812,14.688,1.186,.622,.1,wall);
  box(43.205,5.883,13.415,2.09,.086,2.564,wall);
  bath(b,42.15,y,12.15);
  lamp(b,46.32,6.09,14.381);
  lamp(b,50.45,6.09,14.89);
  box(50.58,y+.127,13.562,3.6,.254,2.79,0xad3743,LINEN);
  bed(b,50.58,y+.234,12.182,0x922d35,0xf1d3a9,2.22);
  picture(b,50.58,y+1.966,12.17,1.774);
  for(const x of [48.989,52.164])tree(b,x,y+.215,12.642,.94);
  obstacle(50.58,13.47,3.38,2.57,y,y+.88);
  tub(b,45.728,y,16.798);
  desk(b,49.066,17.437,y);
  tree(b,52.133,y,16.84,1.21);
  b.toggle(47.17,y,12.407);
  box(46.241,y+1.18,12.168,.14,.154,.064,0xf8ebd9);
  b.finish();
}
