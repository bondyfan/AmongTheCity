import { MathUtils, Vector3 } from 'three';
import { ease } from '../cut.js';
import { joint } from './model.js';

export const release=.7, impact=2.55, stamp=3.35;
const {lerp,clamp}=MathUtils;
const radius=3.95, half=29;
const startYaw=-2.32, endYaw=-1.24, hitAngle=-.34;
const start=new Vector3(-246,926,-342);
const hit=new Vector3(-24,support(hitAngle),-28);
const g=9810, toss=345;
const airtime=(toss+Math.sqrt(toss*toss+2*g*(start.y-hit.y)))/g;

// Height of the lower edge of a tilted cylinder, including its radius.
function support(angle) {
  return half*Math.abs(Math.sin(angle))+radius*Math.abs(Math.cos(angle));
}

// Both the underside of the tread and the top of the paper use the
// same contact. Most deformation happens on impact, the rest in the twist.
export function thickness(t) {
  const load=ease(t,stamp-.021,stamp+.023);
  const twist=ease(t,stamp+.03,stamp+.11);
  return 2*radius*(1-.75*load-.18*twist);
}

function paper(parent,art) {
  const paper=art.part(parent,'Paper, filter and char',art.finish(.86),(loft,thread)=>{
    const rough=(a,b,h,k,t)=>[a,b,h,k*(1+.07*Math.cos(h*3.1+t*5)+.045*Math.sin(t*9-h))];
    const n=art.mobile ? 16 : 32;
    loft('x',0xd9bf95,[[-29,0],[-29,3.8],[-28.8,radius]],n,rough);
    loft('x',0xbc804b,[
      [-28.8,radius],[-27,radius],[-24,radius],[-21,radius],[-18,radius],
      [-15,radius],[-12,radius],[-10,3.98],[-9.8,3.88],
    ],n,rough);
    loft('x',0xe8e0d1,[[-9.8,3.88],[-9.6,radius],[3,radius],[13,radius],[18,3.94],
      [20,3.9,3.9,0,0,.91],[22.5,3.85,3.85,0,0,.54]],n,rough);
    thread(0xc9bbab,[[-9.8,3,-2.61],[21,3,-2.61]],.1);
    loft('x',0x342925,[[22.5,3.85],[23.6,4],[25.7,3.8],[26,0]],n);
    loft('x',0x8e8477,[[25,3.91],[26.8,3.8],[28,3.5],[28.7,2.1],[29,0]],n,
      (a,b,h,k,t)=>[a,b,h+.45*Math.sin(5*t),k*(.76+.39*Math.cos(h*3+t*7))]);
  });
  const ember=art.part(parent,'Cinder',art.basic({vertexColors:true}),loft=>{
    loft('x',0xff5d20,[[23.3,4.03],[24.4,4.05],[25.05,3.96]],art.mobile ? 14 : 32,
      (a,b,h,k,t)=>[a,b,h+.53*Math.cos(t*4),k*(.56+.42*Math.cos(t*7+h))]);
  });
  return (t,pressure)=>{
    const heat=(1-.57*ease(t,impact,impact+.46))*(1-pressure);
    ember.visible=heat>.06;
    ember.material.color.setRGB(1.7*heat,1.3*heat,.85*heat);
    paper.material.color.setScalar(1-.22*pressure);
  };
}

function flakes(parent,art) {
  const bits=joint(parent,'Loose ash');
  const dust=art.finish(.97);
  const count=art.mobile ? 4 : 8;
  const scatter=Array.from({length:count},(_,i)=>{
    const r=.5+.26*(i%4);
    const grain=art.part(bits,'Ash flake',dust,loft=>{
      loft('x',i%3 ? 0x49413c : 0xb9ac98,[[-r,0],[0,r*.48,r*.76],[1.3*r,0]],5);
    });
    const a=2.4*i;
    const first=i<count/2;
    return t=>{
      const age=t-(first ? impact : stamp)-.009*(i%3);
      grain.visible=age>=0;
      if (!grain.visible) return;
      const u=clamp(age/(.17+.043*(i%4)),0,1);
      const travel=u*(2-u)*(first ? 12+i*9 : 32+i*5);
      grain.position.set((first ? -14 : 0)+travel*Math.cos(a),
        .56*r+4*u*(1-u)*(first ? 8+i*2 : 3.2), (first ? -3 : 24)+travel*Math.sin(a));
      grain.rotation.set(a+8*u,5*u,.2*Math.sin(a));
    };
  });
  return t=>{
    bits.visible=t>=impact;
    if (bits.visible) for (const pose of scatter) pose(t);
  };
}

export function fall(parent,art,shadow) {
  const stub=joint(parent,'Cigarette');
  const rollAxis=joint(stub,'Axial roll');
  const finish=paper(rollAxis,art), scatter=flakes(parent,art);
  const center=stub.position;
  const contact=shadow('Paper contact');
  const cast=shadow('Falling shadow');
  return t=>{
    let yaw=startYaw, pitch=0;
    if (t<impact) {
      // Analytic time remap, no frame integration. Slow further just
      // before touchdown, retaining a nonzero impact velocity.
      const q=(t-release)/(impact-release), u=q*(1.25-.25*q*q);
      const seconds=u*airtime;
      center.lerpVectors(start,hit,u);
      center.y=start.y+seconds*(toss-.5*g*seconds);
      pitch=(hitAngle-2*Math.PI)*u;
      yaw=lerp(startYaw,endYaw,u);
      stub.rotation.set(0,yaw,pitch,'YZX');
      rollAxis.rotation.x=1.32*u;
    } else {
      // Energy lost to the granite shortens both the hop and the slide.
      const age=t-impact, skid=clamp(age/.49,0,1);
      const hop=clamp(age/.27,0,1), tap=clamp((age-.27)/.16,0,1);
      const roll=skid*(2-skid);
      yaw=endYaw+.44*roll-.13*ease(t,stamp,stamp+.18);
      pitch=lerp(hitAngle,.107,hop)+.083*Math.sin(Math.PI*hop);
      pitch=lerp(pitch,0,tap);
      center.copy(hit).multiplyScalar(1-roll);
      center.y=Math.max(support(pitch),
        lerp(hit.y,support(.107),hop)+4*18*hop*(1-hop)
        +(radius-support(.107))*tap+4*3.4*tap*(1-tap));
      stub.rotation.set(0,yaw,pitch,'YZX');
      rollAxis.rotation.x=1.32+2.55*roll;
    }
    const pressure=ease(t,stamp-.021,stamp+.023);
    // Flatten in pavement space, independent of the final axial roll.
    if (pressure>0) {
      center.y=thickness(t)/2;
      stub.scale.set(1,center.y/radius,1+.3*pressure);
    } else stub.scale.setScalar(1);
    finish(t,pressure);
    scatter(t);
    const height=center.y, alpha=1-ease(height,6,115);
    const length=2*half*Math.abs(Math.cos(pitch));
    contact(center.x,center.z,yaw,length*1.52+9,13+height*.52,.79*alpha);
    cast(center.x+height*.2,center.z+height*.24,yaw,length*1.9+height,35+height,
      .31*(1-ease(height,12,198)));
    return center;
  };
}
