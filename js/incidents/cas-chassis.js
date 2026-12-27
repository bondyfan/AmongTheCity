import { Parts, sides, tau } from '../airframes/parts.js';
import { black, rubber, dark, white, alloy, steel, mount, amber } from './cas-parts.js';

const radius=.535;
export const axles=[-2.46,2.09];

function wheel(root,s,z) {
  const p=new Parts(),rear=z>0;
  // Revolve the shoulders, sidewalls and recessed wheel dish about the axle.
  function lathe(c,profile) {
    p.patch(c,36,profile.length-1,(u,v,i,j)=>{
      const [x,r]=profile[j];
      return [s*x,r*Math.cos(tau*u),r*Math.sin(tau*u)];
    },s<0);
  }
  function tyre(x,w) {
    lathe(rubber,[[x-w,.30],[x-w,.418],[x-w+.015,.487],[x-w+.043,.523],
      [x-w+.069,.535],[x+w-.069,.535],[x+w-.043,.523],[x+w-.015,.487],
      [x+w,.421],[x+w-.004,.343],[x+w-.013,.307]]);
    for (const r of [.339,.361,.471]) lathe(0x303138,[[x+w-.009,r-.004],[x+w+.002,r],[x+w-.009,r+.004]]);
    for (let i=0;i<36;i++) {
      const a=i*tau/36;
      for(const end of sides) {
        p.box(0x26282a,s*(x+end*(w-.06)),.525*Math.cos(a),.525*Math.sin(a),.104,.022,.062,a);
      }
    }
  }
  const w=rear?.148:.18;
  tyre(.18-w,w);
  if (rear) tyre(.18-3*w-.022,w);
  const dish=rear ? .078 : .184;
  lathe(black,[[-.2,0],[-.2,.31],[dish-.012,.31],[dish-.012,0]]);
  lathe(alloy,[[.163,.321],[.183,.322],[.194,.302],[.17,.287],[dish,.258],[dish,.175],[dish+.023,.151],[dish+.023,.12]]);
  lathe(steel,[[dish+.023,.12],[dish+.045,.113],[dish+.049,.106],[dish+.049,0]]);
  for(let i=0;i<10;i++) {
    const a=i*tau/10,b=a+tau/20;
    const stud=(c,r,x,d,yaw,dist,n)=>p.rod(c,r,[s*x,dist*Math.cos(yaw),dist*Math.sin(yaw)],
      [s*(x+d),dist*Math.cos(yaw),dist*Math.sin(yaw)],r,n);
    stud(dark,.039,dish,.006,b,.224,10);
    stud(black,.031,dish+.006,.003,b,.224,10);
    stud(dark,.024,dish+.021,.009,a,.143,8);
    stud(alloy,.017,dish+.03,.019,a,.143,6);
  }
  const m=mount(root,p,'CAS wheel','trim');
  m.position.set(s*1.04,radius,z);
  return m;
}

export function chassis(root,p) {
  const wheels=[];
  p.box(black,0,.718,0,1.39,.45,7.67);
  for(const s of sides)p.box(dark,s*.512,.455,.14,.12,.19,7.286);
  for (const z of axles) {
    p.rod(black,.133,[-1,radius,z],[1,radius,z]);
    p.oval(dark,0,radius,z,.32,.222,.24);
    for (const s of sides) {
      wheels.push(wheel(root,s,z));
      // Follow the tyre clearance with a formed arch and a separate lip.
      for (const [c,profile] of [[black,[[.70,.57],[1.257,.57],[1.257,.619]]],
        [z<0?white:dark,[[1.247,.594],[1.267,.606],[1.267,.665],[1.239,.685],[.97,.685]]]]) {
        p.patch(c,24,profile.length-1,(u,v,i,j)=>{
          const a=Math.PI*(u*1.08-.04),[x,r]=profile[j];
          return [s*x,radius+Math.sin(a)*r,z+Math.cos(a)*r];
        },s<0);
      }
      p.box(black,s*1.035,.388,z+.635,.403,.396,.033);
      p.box(steel,s*1.035,.242,z+.657,.388,.023,.012);
    }
  }
  for(const s of sides) {
    for(const [z,d] of [[-3.483,.69],[-1.331,.88]]) {
      p.box(dark,s*1.017,.796,z,.304,.713,d);
      p.box(white,s*1.197,1.094,z,.084,.173,d-.038);
      for(let j=0;j<3;j++) {
        const y=.43+.267*j;
        p.box(white,s*1.109,y,z,.287,.11,d);
        p.box(black,s*1.18,y+.067,z,.158,.04,d-.057);
        for(let k=0;k<8;k++)p.box(steel,s*1.221,y+.093,z+d*(k-3.5)/9,.079,.011,.036);
      }
      p.box(black,s*1.204,.85,z,.042,.09,.19);
      p.box(amber,s*1.231,.85,z,.02,.055,.13);
    }
  }
  return travel=>{for(const m of wheels)m.rotation.x=-travel/radius;};
}
