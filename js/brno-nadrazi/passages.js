import { STEPS, flightY, landing } from '../station-layout.js';
import { plate } from '../stationkit.js';
import { floorY, point } from './grounds.js';

export function landingHeight(world,f,beyond){
  const {u,v}=landing(f,beyond), [x,z]=point(u,v);
  return floorY(world.terrain,u,v)??world.heightAt(x,z,world.terrain.heightAt(x,z)+1);
}

export function passages(s,k) {
  function box(x0,x1,z0,z1,h0,h1,finish){
    k.box((x0+x1)/2,(h0+h1)/2,(z0+z1)/2,x1-x0,h1-h0,z1-z0,finish);
  }
  for(const [index,r] of s.rooms.entries()){
    const {u0,u1,v0,v1}=r;
    box(u0,u1,v0,v1,-.22,0,'airtile');
    box(u0,u1,v0,v1,2.95,3.09,'ceiling');
    if(r.openSouth){
      // A low kerb and a paved apron meet the path running along the bank.
      box(u0,u1,v0-1.6,v0+.12,-.63,.32,'step');
      box(u0,u1,v0+.12,v0+.62,-.16,.16,'step');
      box(u0-.25,u1+.25,v0-.76,v0,2.94,3.21,'concrete');
      for(const x of [u0,u1])box(x-.16,x+.16,v0-.4,v0+.1,0,3.21,'airdark');
      k.sign((u0+u1)/2,2.67,v0-.47,5.32,.48,Math.PI,520,plate(['↑  Nádraží    •    Centrum']));
      k.sign((u0+u1)/2,2.49,v0+.25,4.53,.47,0,440,plate(['←  Dornych       Uhelná  →']));
      for(let z=-67;z<0;z+=9){
        for(const x of [u0+.13,u1-.13]){
          k.box(x,1.22,z,.14,2.36,6.52,'airdark');
          k.box(x,1.26,z,.16,2,6.18,'airgrey');
          for(let j=-4;j<=4;j++)k.box(x,1.24+j*.19,z,.18,.025,6.19,'steel');
          k.box(x,2.32,z,.29,.12,6.48,'dark');
        }
      }
    }
    // Keep every stair and the junction at the end of the tram passage
    // open. Shared walls never run through a perpendicular corridor.
    for(const axis of ['u','v'])for(const sign of [-1,1]){
      if(r.openSouth&&axis==='v'&&sign<0)continue;
      const along=axis==='u', other=along?'v':'u', at=r[axis+(sign===1?1:0)];
      let from=r[other+'0'];
      const to=r[other+'1'],gaps=[];
      for(const f of s.flights)if(f.axis===axis&&f.a===at&&Math.sign(f.b-f.a)===sign)
        gaps.push([f.c-f.half,f.c+f.half]);
      for(const q of s.rooms)if(q!==r&&q[axis+'0']<=at&&q[axis+'1']>=at)
        gaps.push([q[other+'0'],q[other+'1']]);
      gaps.push([to,to]);
      for(const [a,b] of gaps.sort((m,n)=>m[0]-n[0])){
        const end=Math.min(a,to);
        if(end>from) {
          const wall=(w,h0,h1,m)=>along?box(at-w,at+w,from,end,h0,h1,m):box(from,end,at-w,at+w,h0,h1,m);
          wall(.075,0,2.95,'tile');
          wall(.09,0,.33,'blacktile');
          wall(.09,2.43,2.72,'navy');
        }
        from=Math.max(from,b);
      }
    }
    const horizontal=index===3, length=horizontal?u1-u0:v1-v0;
    for(let d=2;d<length;d+=4){
      const x=horizontal?u0+d:(u0+u1)/2,z=horizontal?(v0+v1)/2:v0+d;
      k.box(x,2.87,z,horizontal?.3:2.6,.12,horizontal?2.6:.3,'led');
      if(r.openSouth&&d%24===2){
        k.sign(x,2.4,z+.04,4.2,.51,0,440,plate(['↑  Uhelná    •    Vaňkovka']),'south');
        k.sign(x,2.4,z-.04,4.2,.51,Math.PI,440,plate(['↑  Nádražní    •    MHD    •    Centrum']),'north');
      }
      if(d%16===2&&index<2){
        const next=z<-71?'4':z<-54?'3   4':z<-36?'2   3   4':'1   2   3   4';
        k.sign(x,2.4,z+.04,3.55,.47,0,400,plate(['↑  Nástupiště   '+next]),'rail'+next);
        k.sign(x,2.4,z-.04,3.55,.47,Math.PI,400,plate(['↑  Východ   •   Centrum']),'exit');
      }
    }
  }
  // The stairs to the platforms are in the railway subways only.
  k.sign(29.95,2.4,8.14,4.72,.46,0,460,plate(['↑  Uhelná    •    Vaňkovka']),'south');
  k.sign(30,2.39,10.48,4.27,.46,Math.PI,430,plate(['←  Nádraží        Centrum   •   MHD  →']));
  k.sign(37.1,2.36,11.2,3.8,.46,Math.PI,390,plate(['Tramvaje   •   Centrum  →']));
  k.sign(-7.27,2.38,11.7,3.87,.5,0,400,plate(['Nádraží    •    Vaňkovka  →']));
  for(const f of s.flights){
    const axis=f.axis==='u',dir=Math.sign(f.b-f.a),rise=f.top-s.bottom;
    const run=Math.abs(f.b-f.a), width=f.half*2;
    const block=(p,q,y,w,d,h,m)=>k.box(axis?p:f.c+q,y,axis?f.c+q:p,axis?w:d,h,axis?d:w,m);
    for(let i=0;i<STEPS;i++){
      const p=f.a+(i+.5)*(f.b-f.a)/STEPS;
      const h=flightY(s,f,axis?p:f.c,axis?f.c:p)-s.bottom;
      block(p,0,h/2,run/STEPS+.005,width,h,'step');
      block(p-dir*(run/STEPS/2-.032),0,h+.008,.064,width,.016,'nosing');
    }
    const mid=(f.a+f.b)/2;
    for(const side of [-1,1]){
      block(mid,side*f.half,rise/2,run,.12,rise+.35,'airgrey');
      block(mid,side*f.half,rise+1,run,.065,.09,'steel');
      block(mid,side*f.half,rise+.53,run,.045,.045,'steel');
      for(let j=0;j<=5;j++) block(f.a+(f.b-f.a)*j/5,side*f.half,rise+.54,.07,.07,1,'dark');
    }
    block(f.a,0,(rise+3.02)/2,.1,width,rise-2.88,'airwall');
    block(f.a,0,rise+.53,.1,width,1.05,'steel');
    const tram=f.axis==='u'&&f.c>0&&f.to!=='Centrum';
    const label=tram?'Tramvaj '+f.to:typeof f.to==='number'?'Nástupiště '+f.to:'Východ • '+f.to;
    const yaw=axis?-dir*Math.PI/2:dir>0?Math.PI:0;
    k.sign(axis?f.a-dir*.15:f.c,2.47,axis?f.c:f.a-dir*.15,width,.5,yaw,320,plate([label+'  ↑']),label);
    const text=f.c>0||f.to==='Nádražní'?'↓  Podchod • MHD':f.to==='hala'?'↓  Nástupiště 1–4':'↓  Východ • Centrum';
    k.sign(axis?f.a+dir*.12:f.c,rise+.6,axis?f.c:f.a+dir*.12,width,.54,yaw+Math.PI,320,plate([text]),text);
  }
}
