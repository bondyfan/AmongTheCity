import { Sculpt, v } from './sculpt.js';

import { flutes } from './flutes.js';
import { grain, weather } from './finish.js';

const rubber=0x1e2021, steel=0x919597, teal=0x36525b, deep=0x26373e;
const hi=0xc75a1e, ash=0x4c4e50;
const back=-.474, front=-.267;

function glove(s, x, side) {
  const grip=side>0 ? -.103 : -.113;
  const canvas=0x977448, pad=0x342e2a, hide=0x765437, seam=0xba9562;
  s.oval(hide,x-.035,grip-.004,side*.018,.047,.055,.037,.21);
  s.oval(pad,x-.061,grip-.008,side*.033,.036,.048,.036,.24);
  s.oval(canvas,x-.039,grip-.004,side*.044,.035,.043,.018,-.22);
  s.rod(seam,[x-.064,grip+.02,side*.055],[x-.03,grip+.034,side*.055],.0016);
  // One bent loft per digit. The leading joint wraps around the handle
  // before the padded fingertip comes back towards the palm.
  for(let i=0;i<4;i++) {
    const y=grip+.032-.021*i+(i===0 && side>0 ? .008 : 0);
    const r=[.0112,.0116,.0105,.009][i];
    const end=[.003,.001,-.003,-.009][i];
    const k=side>0 && !i ? .009 : 0;
    const finger=[
      [-.046,.23,.023,canvas],[-.03,.96,.027,canvas],[-.013,1,.031,canvas],
      [.001,.95,.031,hide],[.005,1,.029,canvas],[.015,.97,.026,hide],
      [.024+k,.94,.017,pad],[.03+k,1,.005,pad],[.028+k,.95,-.01,pad],
      [.02+k,.94,-.023,pad],[.008+k,.91,-.028,pad],[end,.83,-.029,pad],
      [end-.008,0,-.029,pad],
    ];
    // Sweep each knuckle along its own tangent in the XZ plane.
    const rings=finger.map(([,scale,,c],j)=>[j,r*scale,.012*scale,0,0,c]);
    s.loft(canvas,rings,12,.72,p=>{
      const j=p.y, a=finger[Math.max(0,j-1)], b=finger[Math.min(j+1,finger.length-1)];
      const dx=b[0]-a[0], dz=side*(b[2]-a[2]), n=Math.hypot(dx,dz);
      p.set(x+finger[j][0]-dz*p.z/n,y-p.x+.002*Math.sin(j*.72+i),side*finger[j][2]+dx*p.z/n);
    });
    for(let j=0;j<7;j++){
      const u=x-.024+j*.005;
      s.rod(seam,[u,y+.005,side*.04],[u+.003,y+.005,side*.04],.00054,.00039,5);
    }
  }
  s.oval(hide,x-.019,grip+.029,-side*.031,.041,.018,.02,-.52);
  s.oval(pad,x+.009,grip+.013,-side*.032,.023,.015,.014,-.4);
  s.rod(seam,[x-.041,grip+.045,-side*.044],[x-.009,grip+.026,-side*.05],.0012);
  return v(x-.071,grip-.013,side*.037);
}
function casing(s) {
  s.box(rubber,-.419,-.013,0,.201,.135,.102,.015);
  s.box(teal,-.41,-.007,0,.186,.121,.113,.016);
  s.box(deep,-.366,-.06,0,.087,.102,.107,.008);
  s.box(rubber,-.364,-.088,0,.079,.062,.1,.007);
  s.box(ash,-.362,-.115,0,.065,.016,.092);
  s.box(rubber,-.5,-.011,0,.04,.127,.106,.009);
  for (const side of [-1,1]) {
    const z = a => a*side;
    s.box(deep,-.403,.002,z(.055),.103,.054,.009,.004);
    s.box(rubber,-.403,.002,z(.059),.096,.046,.006,.003);
    for(let i=0;i<6;i++) s.box(ash,-.435+i*.012,.002,z(.063),.004,.022,.003);
    for (let i=0;i<5;i++) {
      const y = .023-i*.012;
      s.rod(rubber,[-.48,y,z(.055)],[-.458,y+.006,z(.057)],.004);
      s.box(rubber,-.367+i*.009,-.071,z(.055),.004,.04,.003);
    }
    for (const x of [-.46,-.36]) {
      s.rod(ash,[x,.036,z(.053)],[x,.036,z(.059)],.005);
      s.box(rubber,x,.036,z(.06),.007,.0015,.001);
    }
  }
  s.rod(rubber,[back,-.042,0],[back-.016,-.178,0],.028,.024);
  s.box(hi,back+.026,-.058,0,.022,.035,.027);
  s.box(deep,back-.006,-.179,0,.11,.041,.086,.009);
  s.box(rubber,back+.004,-.211,0,.144,.069,.096,.008);
  s.box(ash,back+.004,-.228,0,.145,.007,.098);
  s.box(hi,back+.062,-.188,0,.03,.021,.094);
  for (let i=0;i<4;i++) s.box(i<3 ? 0x71d89a : ash,back-.042+i*.011,-.204,.049,.008,.006,.002);

  // Split clamp, rubber bellows, a worn orange depth band and steel lip.
  const rings=[
    [-.345,0],[-.344,.059,ash],[-.314,.053,ash],[-.31,.051,rubber],
    [-.307,.052,steel],[-.305,.052,steel],[-.303,.05,ash],[-.293,.046,ash],
    [-.29,.047,rubber],[-.287,.05,rubber],[-.252,.05,rubber],[-.25,.046,ash],
    [-.249,.041,steel],[-.239,.041,steel],[-.238,.038,rubber],
    [-.235,.041,ash],[-.231,.043,rubber],[-.202,.04,rubber],[-.196,.036,ash],
    [-.193,.035,rubber],[-.191,.035,hi],[-.189,.035,hi],[-.188,.034,rubber],
    [-.183,.034,rubber],[-.179,.03,ash],[-.178,.026,steel],[-.173,.026,steel],
    [-.172,.023,rubber],[-.166,.021,rubber],[-.163,.015,ash],[-.163,.009,rubber],[-.163,0],
  ];
  s.loft(rubber,rings.map(([x,r,c])=>[x,r,r,0,0,c]),48,1,p=>p.set(p.y,-p.x,p.z));
  for(let i=0;i<32;i++) {
    const y=Math.sin(i*Math.PI/16), z=Math.cos(i*Math.PI/16);
    s.rod(ash,[-.23,.042*y,.042*z],[-.201,.039*y,.039*z],.00175,.0015,6);
    if(i%2===0) s.rod(ash,[-.284,.049*y,.049*z],[-.256,.049*y,.049*z],.0023);
  }
  for(let i=0;i<45;i++) {
    const a=3.1*Math.sin(i*31.7), dy=Math.cos(a), dz=Math.sin(a);
    const x=-.253-.03*(.5+.5*Math.sin(i*5));
    s.rod(i%3 ? 0x7d7462 : steel,[x,dy*.0501,dz*.0501],
      [x-.003,dy*.0501-.001*dz,dz*.0501+.001*dy],.00048,.00012,5);
  }
  s.box(ash,front,-.039,.032,.039,.037,.035);
  s.rod(steel,[front,-.04,.046],[front,-.04,.053],.009,.008,6);
  s.rod(rubber,[front,-.04,.052],[front,-.04,.054],.004,.004,6);
  s.rod(rubber,[front,-.03,0],[front,-.18,0],.021,.024);
  for(const y of [-.059,-.17]) s.rod(ash,[front,y,0],[front,y-.012,0],.031);
}

export function hammer(parent,mat) {
  const s=new Sculpt(), leather=new Sculpt();
  casing(s);
  const surface=mat.clone();
  surface.map=grain(false);
  const tool=weather(s.finish(parent,'mason-drill',surface),7.1);
  const trigger=glove(leather,back,1);
  const brace=glove(leather,front,-1);
  weather(leather.finish(tool,'mason-gloves',surface),11);
  return {tool,spin:flutes(tool),trigger,brace};
}
