import { WOOD,BRASS,LAMP,TILE,RUG,STONE,oak,walnut,gold,black,ivory,half } from './studio.js';
import { plant } from './fittings.js';
import { alongX,desk } from './layout.js';
import { services } from './services.js';

function sails({cyl,box,ball,flush}) {
  for(let i=0;i<4;i++) {
    const a=half*i,c=Math.cos(a),s=Math.sin(a);
    function slat(u,v,w,h,z,color,f) {
      box(u*c-v*s,u*s+v*c,z,w,h,.032,color,f,0,0,a);
    }
    slat(0,.52,.057,1.14,0,gold,BRASS);
    for(const u of [.097,.205,.305])slat(u,.686,.024,.794,0,0xb52328,WOOD);
    for(let n=0;n<8;n++)slat(.147,.302+n*.11,.351,.022,.021,0xd73021,WOOD);
    for(let n=0;n<6;n++)ball(-s*(.23+n*.16),c*(.23+n*.16),.037,.033,.033,.033,0xffd697,LAMP);
  }
  cyl(0,0,.041,.237,.147,.237,0xb61f29,BRASS,half);
  ball(0,0,.129,.124,.124,.088,gold,BRASS);
  const rotor=flush('Lopatky mlýna');
  rotor.position.set(desk.x-1.701,4.926,desk.z+.315);
  rotor.rotation.y=0;
  rotor.scale.setScalar(.9);
  rotor.rotation.z=.69;
  return rotor;
}

// The west entrance is one storey above the courtyard. The fittings inside
// the doorway are reconstructed, including the size and movement of the mill.
function mill(k) {
  const {cyl,cone,rod,box,ball,block}=k,x=-2.52,z=-9.361;
  block(-2.741,z,1.555,2.1,5.97,3.15);
  cyl(x,3.303,z,1.531,.301,1.531,0x92745a,STONE);
  for(let i=0;i<15;i++) {
    const d=1.19-i*.037;
    cyl(x,3.486+i*.112,z,d,.115,d,i%2?0xa71716:0xb42720,WOOD);
    if(i%4===0)cyl(x,3.534+i*.112,z,d+.022,.026,d+.022,black,BRASS);
  }
  for(const a of [-.98,0,.98]) {
    const c=Math.cos(a),s=Math.sin(a);
    for(const dy of [0,.654]) {
      const r=dy?.461:.577,u=x-c*r,v=z+s*r,b=3.78+dy;
      box(u,b,v,.067,.265,.174,0xffbd63,LAMP,0,a);
      box(u-c*.04,b,v+s*.04,.027,.265,.019,black,0,0,a);
      box(u-c*.04,b,v+s*.04,.027,.021,.181,black,0,0,a);
    }
  }
  cyl(x,4.073,z,1.48,.064,1.48,walnut,WOOD);
  for(let i=0;i<22;i++) {
    const a=2*Math.PI*i/22,b=2*Math.PI*(i+1)/22;
    const u=x-.69*Math.cos(a),v=z+.69*Math.sin(a);
    cyl(u,4.212,v,.019,.235,.019,black);
    rod(u,4.331,v,x-.69*Math.cos(b),4.331,z+.69*Math.sin(b),.028,gold);
  }
  for(let i=0;i<4;i++) {
    const d=1.082-i*.208;
    cone(x,5.22+i*.147,z,d,.226,d,i%2?0x901316:0xb4231b,WOOD);
  }
  cyl(x,5.131,z,1.084,.05,1.084,gold,BRASS);
  ball(x,5.847,z,.127,.146,.127,gold,BRASS);
  rod(x,4.926,z,-3.125,4.926,z,.083,black);
}

function frontDesk(studio) {
  const k=alongX(studio,desk.x+7.66,0,desk.z-2.81,1);
  const {box,ball,cyl,light,label,solid,lamp,flush}=k;
  box(-1.61,4.574,-8.554,.065,2.843,4.354,0x683725,WOOD);
  for(const y of [3.38,4.192,5.751])box(-1.666,y,-8.554,.076,.069,4.354,gold,BRASS);
  // Room key hooks, turned trim, brass clock and illuminated hotel plaque.
  box(-1.673,4.869,-7.98,.085,1.055,1.124,walnut,WOOD);
  for(let i=0;i<4;i++)for(let j=0;j<3;j++) {
    const z=-8.377+.265*i,y=4.547+.312*j;
    box(-1.723,y,z,.023,.278,.235,0x351b14);
    ball(-1.763,y+.076,z,.063,.036,.038,gold,BRASS);
    if((i+j)%3!==0)box(-1.783,y,z,.021,.156,.073,0xf2cc88,BRASS);
  }
  for(const [x,r,c] of [[-1.715,.518,gold],[-1.754,.452,ivory]])
    cyl(x,5.171,-6.991,r,.073,r,c,0,0,0,half);
  for(let i=0;i<12;i++) {
    const a=i*Math.PI/6;
    box(-1.802,5.171+.18*Math.cos(a),-6.991+.18*Math.sin(a),.018,.044,.013,black,0,a);
  }
  for(const a of [.84,-1.02])box(-1.816,5.171+.078*Math.cos(a),-6.991+.078*Math.sin(a),.023,.156,.017,black,0,a);
  label('Moulin Rouge',-1.726,5.622,-7.5,2.088,.343,-half,'#f8e6bf','#701519','italic Georgia');
  box(-2.543,5.897,-8.576,1.927,.198,4.472,walnut,WOOD);
  for(const z of [-7.21,-8.14,-9.12,-9.94])lamp(-3.262,z,5.792,.124);
  light(-3.375,-8.283,.92,.16,1.58,1);
  mill(k);
  solid(-2.81,3.679,-7.66,.594,1.05,1.658,0x713924,WOOD);
  for(let i=0;i<19;i++)box(-3.116,3.671,-8.432+i*.086,.038,.752,.072,0x9b5736,WOOD);
  for(const y of [3.285,4.062,4.18])box(-2.81,y,-7.66,.689,.048,1.714,gold,BRASS);
  box(-2.81,4.223,-7.66,.766,.072,1.769,0x3e2a29,STONE);
  label('RECEPCE',-3.151,3.771,-7.653,1.113,.245,-half);
  box(-2.78,4.445,-7.11,.066,.286,.462,black,0,0,0,-.116);
  box(-2.714,4.359,-7.11,.132,.197,.127,black);
  box(-2.688,4.273,-7.11,.239,.026,.354,black);
  box(-2.926,4.271,-7.598,.314,.021,.416,ivory,0,0,.18);
  k.rod(-3.015,4.294,-7.675,-2.885,4.294,-7.714,.015,black);
  cyl(-2.961,4.285,-8.203,.192,.041,.192,black);
  ball(-2.961,4.328,-8.203,.164,.119,.164,gold,BRASS);
  cyl(-2.961,4.393,-8.203,.032,.054,.032,black);
  plant(studio,.284,-9.327,3.15,1.83);
  flush('Recepce u horního vstupu');
}

export function reception(k) {
  const {box,label,lamp,flush}=k;
  const rotor=sails(k);
  frontDesk(k);
  box(-.97,-.021,-5.54,8.46,.042,10.72,0x986952,TILE);
  box(4.704,-.021,-5.54,2.888,.042,10.72,0x5c2533,RUG);
  box(0,-.021,-.088,2.4,.042,.19,0x986952,TILE);
  for(const [x,w] of [[-3.2,4],[3.68,4.96]])box(x,1.54,-.208,w,3.08,.055,ivory);
  box(0,2.821,-.207,2.4,.55,.055,walnut,WOOD);
  box(-5.154,1.54,-5.54,.08,3.08,10.72,0xc9a982,STONE);
  box(.48,1.54,-10.851,11.35,3.08,.08,ivory);
  services(k);
  for(const x of [3.38,5.55])for(const z of [-1.57,-5.27,-9.41])lamp(x,z);
  for(const x of [-1.4,.2,1.74])lamp(x,-2.05,3.09,.176);
  plant(k,5.43,-.86,0,1.88);
  label('BAR   •   WELLNESS   ›',4.24,2.47,-.263,2.48,.342,Math.PI);
  flush('Vstup z nádvoří');
  return rotor;
}
