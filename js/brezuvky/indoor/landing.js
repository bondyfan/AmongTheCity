import { WOOD,BRASS,RUG,LANDSCAPE,ivory,walnut,oak,gold } from './studio.js';
import { alongX,entry,attic,lower,upper } from './layout.js';
import { windowFrame,plant,table,sofa,stairs,rail } from './fittings.js';

function staircase(k) {
  const {box,solid,label,lamp,rod}=k;
  stairs(k,lower);
  // Close the backs of both flights and guard the cutouts in the floors.
  solid(lower.x,1.51,-2.066,lower.width,3.02,.105,walnut,WOOD);
  rail(k,8.34,2.447,9.94,2.447,entry);
  for(const x of [8.34,9.94])rail(k,x,-1.965,x,2.447,entry);
  stairs(alongX(k,0,entry,0,1),{x:-upper.z,width:upper.width,start:upper.start,end:upper.end});
  solid(14.913,4.59,upper.z,.093,2.879,upper.width,walnut,WOOD);
  rail(k,10.104,-3.86,10.104,-2.18,attic);
  for(const z of [-3.86,-2.18])rail(k,10.104,z,14.86,z,attic);
  // Right-hand door off the long corridor, opening onto a shared landing.
  for(const [a,b] of [[6.38,8.302],[9.974,16.182]])
    solid((a+b)/2,4.59,-4.017,b-a,2.88,.124,ivory);
  box(9.14,5.75,-4.017,1.692,.553,.122,ivory);
  for(const x of [8.273,10.006])box(x,4.347,-4.017,.087,2.392,.183,walnut,WOOD);
  box(9.14,5.479,-4.017,1.816,.099,.197,oak,WOOD);
  label('POKOJE   ↑     KLUB   ↓',9.14,5.764,-4.093,2.174,.318,Math.PI);
  solid(8.294,4.311,-3.225,.083,2.325,1.59,walnut,WOOD);
  for(const y of [3.51,5.24])box(8.343,y,-3.225,.023,.047,1.361,gold,BRASS);
  rod(8.392,4.158,-2.586,8.392,4.158,-2.81,.045,gold);
  label('POKOJE   ›',10.92,5.133,-3.922,1.434,.279);
  label('KLUB   ↓',9.14,5.055,2.567,1.35,.312,Math.PI);
  box(9.14,5.055,2.597,1.452,.378,.06,walnut,WOOD);
  for(const x of [6.45,16.121])solid(x,4.59,-2.106,.12,2.88,3.812,ivory);
  lamp(9.14,-2.891,6.019);
  lamp(9.14,.481,6.019);
  lamp(14.961,-2.938,8.47);
}

function landing(k) {
  const {box,lamp,solid,label}=k;
  for(const y of [0,entry]) {
    box(11.75,y+1.49,6.953,7.5,2.98,.08,ivory);
    for(const x of [8.044,15.456])box(x,y+1.49,3.41,.084,2.98,7.18,ivory);
    for(const x of [9.44,13.37])windowFrame(k,x,6.856,2.05,y,-1);
    lamp(9.41,4.43,y+3.01);
    lamp(13.71,3.711,y+3.01);
  }
  box(11.75,-.021,3.41,7.5,.042,7.18,0x856556,RUG);
  box(11.75,6.038,3.41,7.5,.09,7.18,ivory);
  box(11.76,.013,3.538,7.34,.025,1.655,0x6a3441,RUG);
  box(12.261,.013,1.215,1.64,.025,2.84,0x6a3441,RUG);
  for(const y of [0,entry]) {
    sofa(k,11.754,6.083,4.96,-1,y);
    table(k,11.75,4.984,1.48,y);
    plant(k,14.891,5.988,y,1.691);
  }
  solid(14.88,1.51,1.212,.141,3.02,2.878,ivory);
  box(10.731,2.802,-.224,5.389,.432,.111,walnut,WOOD);
  label('‹   GARÁŽE    PRÁDELNA           FITNESS    KLUB   ›',11.996,2.805,-.153,4.453,.319);
  label('‹   POKOJE     RESTAURACE   ›',11.977,2.805,-.289,3.128,.311,Math.PI);
  lamp(12.13,.669,3.01);
  label('RESTAURACE   ↑',9.14,2.72,2.579,1.845,.288);
  box(9.14,2.72,2.54,1.955,.32,.052,walnut,WOOD);
}

export function mainLevel(k,width,depth) {
  const {box,solid,flush,label,lamp}=k;
  const left=-5.2,right=left+width;
  function slab(a,b,c,d,carpet=0x293d53) {
    box((a+b)/2,3.08,(c+d)/2,b-a,.121,d-c,0x968679);
    box((a+b)/2,3.145,(c+d)/2,b-a,.01,d-c,carpet,RUG);
  }
  slab(left,right,-depth,-3.12);
  slab(left,18.66,-3.12,-2);
  slab(left,8.34,-2,-.18);
  slab(9.94,18.66,-2,-.18);
  slab(26.45,right,-3.12,-.18);
  slab(8,8.34,-.18,2.4);
  slab(9.94,15.5,-.18,2.4);
  slab(8,15.5,2.4,7);
  for(const [a,b,c,d] of [[left,right,-depth,-3.86],[left,10.104,-3.86,-2.18],
    [14.86,right,-3.86,-2.18],[left,right,-2.18,-.18]])
    box((a+b)/2,6.071,(c+d)/2,b-a,.088,d-c,0xefe3d5);
  box(left+width/2,4.59,-10.851,width,2.88,.088,ivory);
  box(28.751,4.59,-5.54,.088,2.88,10.719,ivory);
  for(const [a,b] of [[-5.2,8],[15.5,16.3],[28.1,28.8]])solid((a+b)/2,4.59,-.238,b-a,2.88,.099,ivory);
  for(const [a,b] of [[-10.9,-8.2],[-6.4,-.18]])box(-5.143,4.59,(a+b)/2,.094,2.88,b-a,ivory);
  for(const [a,b] of [[-10.86,-5.55],[-3.792,-.238]])solid(6.418,4.59,(a+b)/2,.138,2.88,b-a,ivory);
  solid(11.409,4.59,-6.385,9.967,2.88,.14,ivory);
  for(const x of [7.64,11.7,15.9,19.92,24.07,27.67])lamp(x,-5.13,6.013,.29);
  box(16.871,3.164,-5.13,20.86,.02,1.451,0x194439,RUG);
  for(const z of [-5.855,-4.402])box(16.871,3.179,z,20.86,.012,.035,0xd1a678);
  for(const [x,z,width] of [[11.41,-6.302,9.96],[7.344,-4.102,1.85],[13.078,-4.102,6.21]]) {
    box(x,3.257,z,width,.214,.047,walnut,WOOD);
    box(x,4.049,z,width,.068,.045,oak,WOOD);
    box(x,4.087,z,width,.016,.051,gold,BRASS);
  }
  for(const [x,z] of [[7.833,-6.29],[10.038,-6.29],[12.225,-6.29],[11.74,-4.114],[14.042,-4.114]]) {
    box(x,4.858,z,1.216,.826,.076,walnut,WOOD);
    box(x,4.858,z,1.132,.742,.084,ivory);
    box(x,4.858,z,1.018,.626,.088,0x829fae,LANDSCAPE);
    box(x,5.362,z,.597,.049,.156,gold,BRASS);
  }
  label('BAZÉN   ›',14.631,4.77,-6.299,1.91,.307);
  for(const x of [9.4,13.2,17,20.8,24.6,27.7])windowFrame(k,x,-10.777,1.66,entry);
  for(const x of [9.41,13.18,17.41,21.07,24.733,27.194]) {
    sofa(k,x,-9.873,2.237,1,entry);
    table(k,x,-8.517,1.44,entry);
    lamp(x,-8.024,6.01);
  }
  flush('Chodba od restaurace k bazénové hale');
  staircase(k);
  landing(k);
  flush('Dveře ke schodišti a dolní rozcestí');
}
