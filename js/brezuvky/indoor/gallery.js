import { WOOD,BRASS,LAMP,RUG,black,ivory,gold,half } from './studio.js';
import { flights,rail,ivy } from './fittings.js';
import { poolReflection } from './reflection.js';
import { basin } from './basin.js';
import { planter,rainforest,patch } from './tropical.js';

const charcoal=0x323136;

function poolStair(k) {
  const {box,rod,block}=k;
  const {x,start,end,width}=flights[1],dz=(end-start)/18;
  for(let i=1;i<=18;i++) {
    const z=start+(i-.5)*dz,y=i*.175;
    const turn=Math.max(0,4-i)*.076;
    box(x,y-.04,z,width,.08,dz+.023,black,0,0,turn);
    box(x,y-.012,z-.119,width,.024,.021,gold,BRASS,0,turn);
    box(x,y-.083,z-.077,.377,.018,.024,0xffefc9,LAMP,0,turn);
    for(const dir of [-1,1]) {
      const u=x+dir*width/2;
      for(const v of [-.064,.064])rod(u,y-.051,z+v,u,y+.974,z+v,.022,black);
    }
  }
  // Back of the flight, below the landing. Stop ground-level approaches
  // from snapping up onto the final tread.
  rail(k,x-width*.5,end-.026,x+width*.5,end-.026,.085);
  for(const dir of [-1,1]) {
    const u=x+dir*width/2;
    rod(u,.01,start,u,3.102,end,.092,black);
    rod(u,.843,start,u,3.992,end,.031,black);
    block(u,(start+end)/2,.048,end-start,4.2);
    // Curved handrail returns at the bottom and at the upper landing.
    const curve=new k.T.CatmullRomCurve3([
      [u,.38,start],[u,.972,start],[u,1.278,start+.325],
      [u,4.061,end-.281],[u,4.19,end],[u+dir*.01,4.19,end+.085]
    ].map(p=>new k.T.Vector3(...p)));
    const tube=new k.T.TubeGeometry(curve,28,.034,8,false);
    k.add(tube,0,0,0,1,1,1,0xc0a360,BRASS);tube.dispose();
  }
}

function balcony(k) {
  const {box,lamp,solid}=k;
  // Bridge at the window, wide gallery opposite the cliff and narrow
  // passage behind the arches. Preserve the landing around the flight.
  for(const [a,b,c,d] of [[16.3,28.1,8.33,10.55],[26.45,28.1,-.18,8.33],
    [16.3,18.66,-.18,3.28],[16.3,20.14,3.28,4.51],[16.3,19.4,4.51,8.33]]) {
    box((a+b)/2,3.005,(c+d)/2,b-a,.246,d-c,charcoal);
    box((a+b)/2,3.139,(c+d)/2,b-a,.022,d-c,0x354765,RUG);
  }
  for(const [x,z,X,Z] of [[18.66,-3.12,26.45,-3.12],[26.45,-3.12,26.45,-.18],
    [18.66,-3.12,18.66,3.28],[20.14,3.28,20.14,4.51],[20.14,4.51,19.4,4.51],
    [19.4,4.51,19.4,8.33],[19.4,8.33,26.45,8.33]]) {
    rail(k,x,z,X,Z,3.15);
    box((x+X)/2,3.007,(z+Z)/2,Math.abs(X-x)+.047,.33,Math.abs(Z-z)+.047,charcoal);
  }
  box(17.515,6.049,5.19,2.4,.16,10.72,ivory);
  box(27.29,6.049,5.19,1.61,.16,10.72,ivory);
  for(const z of [.181,3.31,6.491,9.412]) {
    box(16.614,4.54,z,.402,2.89,.322,ivory);
    lamp(17.573,z,5.933,.151);
    lamp(27.232,z,5.933,.122);
    box(16.589,1.453,z,.346,2.91,.261,charcoal);
    for(const y of [.611,3.76])if(z<9) {
      box(16.608,y,z+1.516,.189,.638,2.343,0xe3dbce);
      for(let j=0;j<25;j++)box(16.71,y,z+.414+j*.091,.015,.6,.026,ivory);
    }
    if(z<9)planter(k,16.908,z,3.15,1.948);
  }
  for(const z of [.824,3.388,6.66,8.463])planter(k,16.913,z,.083,1.643);
  for(const x of [19.13,25.17]) {
    solid(x,1.47,8.57,.156,2.91,.197,charcoal);
    box(x,2.955,8.167,.419,.519,.313,black);
    k.cyl(x,2.93,7.992,.245,.091,.245,x<21?0x75b692:0xd1528e,LAMP,half);
    ivy(k,x+.231,3.224,8.164,1.041);
  }
  ivy(k,22.352,3.221,8.217,4.81);
  box(19.741,3.127,4.554,.667,.163,.161,charcoal);
  ivy(k,19.743,3.224,4.641,.641);
  ivy(k,19.426,3.191,6.372,.262);
  for(const x of [17.552,20.912,24.27,27.23]) {
    lamp(x,9.56,6.136,.122);
    lamp(x,9.56,2.853,.126);
  }
  for(const z of [1.32,4.6,7.53])lamp(17.571,z,2.853,.124);
  for(const z of [1.243,5.662])lamp(22.727,z,6.144,.156);
  for(const x of [21.64,23.111])chair(k,x,10.049,3.15,0x966f4d);
  planter(k,17.341,10.107,3.15,2.064);
  planter(k,17.244,10.05,.085,2.173);
  planter(k,24.909,10.113,.085,1.685);
  for(const [x,z,height] of [[17.547,9.791,1.336],[17.182,9.743,1.573],[24.693,9.961,1.291]]) {
    k.rod(x-.118,.621,z+.131,x,height,z,.017,0x457131,0);
    for(let i=0;i<5;i++) {
      const a=i*2*Math.PI/5;
      k.ball(x+.05*Math.sin(a),height+.05*Math.cos(a),z,.082,.115,.056,0xe83226,0,.25,0,-a);
    }
    k.ball(x,height,z-.055,.053,.056,.091,0xf6bb57);
  }
  for(const u of [21.52,22.617,23.72])box(u,1.341,10.494,.084,2.68,.085,ivory);
  for(const h of [.176,2.311,2.623])box(22.62,h,10.494,2.299,.105,.085,ivory);
  for(const u of [22.487,22.747])k.rod(u,.963,10.427,u,1.277,10.427,.024,gold);
}

function chair(k,x,z,y,c=0xa4353c) {
  const {box,rod,block}=k;
  block(x,z,.533,.554,y+.845,y);
  k.cyl(x,y+.467,z,.542,.114,.537,c);
  for(const dir of [-1,1]) {
    for(const side of [-1,1])rod(x+dir*.219,y,z+side*.208,x+dir*.174,y+.448,z+side*.178,.032,c);
    rod(x+dir*.212,y+.497,z+.162,x+dir*.243,y+.892,z+.253,.04,c);
  }
  for(let j=0;j<5;j++)box(x,y+.621+j*.06,z+.203+j*.015,.47,.049,.043,c,WOOD);
}

function arches(k) {
  // Solid spandrels above elliptical openings, with a genuine corridor
  // behind them rather than an arch drawn onto a wall.
  const {box,solid}=k;
  function bay(z,r,y,high) {
    const top=high?6.041:2.891;
    const h=y+1.672;
    for(const x of [26.445,26.702])patch(k,22,1,(u,t)=>{
      const a=u*Math.PI;
      return [x,t?top:h+.849*Math.sin(a),z+r*Math.cos(a)];
    },charcoal,0,true);
    patch(k,22,1,(u,t)=>[26.445+.257*t,h+.849*Math.sin(u*Math.PI),z+r*Math.cos(u*Math.PI)],charcoal,0,true);
    if(high && z<8) {
      solid(26.574,y+.312,z,.26,.624,r*2,charcoal);
      box(26.574,y+.663,z,.303,.086,r*2,black);
      k.rod(26.543,y+1.04,z-r,26.543,y+1.04,z+r,.072,gold);
    }
  }
  for(let i=0;i<4;i++) {
    const z=1.16+i*2.69;
    bay(z,1.037,3.15,true);
    if(i>=2)bay(z,1.037,0,false);
    else box(26.574,1.451,z,.26,2.902,2.69,charcoal);
    for(const dir of [-1,1]) {
      const p=z+dir*1.191;
      solid(26.574,4.602,p,.261,2.902,.308,charcoal);
      if(i>=2)solid(26.574,1.444,p,.261,2.884,.308,charcoal);
    }
    if(i!==3)k.lamp(27.313,z,2.858,.13);
  }
  chair(k,25.853,7.754,.085);
  k.cyl(25.921,.825,7.051,.862,.081,.862,0x9a2739,RUG);
  k.cyl(25.921,.452,7.051,.068,.736,.068,black,BRASS);
  k.block(25.921,7.051,.751,.751,.896);
}

export function poolHall(k,club) {
  const {box,sun,label,flush}=k;
  box(22.2,6.201,5.185,11.8,.099,10.73,0x2d2929);
  box(22.51,6.004,-1.653,7.977,.041,2.962,0x2d2929);
  box(16.361,3.1,5.185,.115,6.2,10.73,charcoal);
  box(28.039,3.1,3.983,.115,6.2,8.323,charcoal);
  box(28.039,4.375,9.331,.115,3.65,2.438,charcoal);
  sun(22.2,10.42,5.91,.22);
  box(22.53,4.595,-3.237,4.529,2.896,.168,charcoal);
  k.block(22.53,-3.237,4.529,.168,6.044,3.15);
  label('Party hotel',22.53,4.829,-3.141,3.449,.852,0,'#ffb0ac','#371922','italic Georgia');
  label('PAVILON   ›',27.859,2.723,9.36,1.784,.29,-half);
  box(27.27,5.753,-.31,1.642,.543,.164,charcoal);
  label('POKOJE',27.191,5.712,-.217,1.366,.274);
  poolStair(k);
  balcony(k);
  arches(k);
  const gallery=flush('Prosklená galerie nad bazénem');
  const water=basin(k);
  const cliff=rainforest(k);
  poolReflection(k,water,[gallery,cliff,club]);
}
