import { plate } from '../stationkit.js';
import { bayRailings, tracks, section } from './plan.js';
import { point, deckY, floorY } from './grounds.js';
import { local } from '../station-layout.js';
import { propFacing, SEAT_H } from '../furniture.js';
import { inLandmark } from '../landmarks.js';
import { CHUNK } from '../config.js';

// Mapped seats are still used by the city's pedestrians. A replaced roof
// suppresses ordinary street furniture underneath it. Restore those seats
// once, in the same orientation as the pedestrian's sitting pose.
function benches(k,s,world,base) {
  const keys=new Set();
  for(let x=-2;x<=2;x++)for(let z=-2;z<=2;z++){
    const cell=world.city.chunkIndex.get((Math.floor(s.x/CHUNK)+x)+','+(Math.floor(s.z/CHUNK)+z));
    for(const f of cell?.furniture??[]){
      if(f.k!=='bench'||keys.has(f))continue;
      const [px,pz]=f.p[0],{u,v}=local(s,px,pz);
      if(v>-26||!inLandmark(cell.buildings,px,pz))continue;
      const y=floorY(world.terrain,u,v);
      if(y===null)continue;
      keys.add(f);
      const yaw=propFacing(cell,f)+s.angle, c=Math.cos(yaw),sn=Math.sin(yaw);
      const block=(a,b,h,w,d,l,m)=>k.box(u+a*c+b*sn,y-base+h,v-a*sn+b*c,w,l,d,m,{y:yaw});
      for(const a of [-.78,.78])block(a,0,.2,.08,.42,.4,'dark');
      for(const a of [-.17,0,.17])block(0,a,SEAT_H-.04,1.8,.15,.08,'wood');
      block(0,-.23,.68,1.8,.08,.47,'wood');
    }
  }
}

export function shelters(k,s,world,base) {
  const t=world.terrain;
  const Y=(u,v)=>t.heightAt(...point(u,v))-base;
  const nearStairs=(u,v)=>s.flights.some(({span:b})=>u>b.u0-1.6&&u<b.u1+1.6&&v>b.v0-1&&v<b.v1+1);
  function seat(u,y,v){
    for(const a of [-.8,.8])k.box(u+a,y+.22,v,.12,.44,.47,'steel');
    k.box(u,y+.49,v,2.4,.11,.5,'wood');
    k.box(u,y+.76,v-.22,2.4,.46,.12,'wood');
  }
  benches(k,s,world,base);
  // Masts and diagonal struts sit inside each platform outline.
  tracks.forEach((row,i)=>{
    const roof=4.92;
    for(let j=1;j<row.length;j++){
      const [u,a,b]=row[j-1], [x,c,d]=row[j];
      const dv=(c+d-a-b)/2, yaw=-Math.atan2(dv,x-u);
      const len=Math.hypot(x-u,dv)+.58, width=(b-a+d-c)/2;
      const p=(u+x)/2, v=(a+b+c+d)/4;
      k.box(p,roof,v,len,.19,width,'soffit',{y:yaw});
      for(const side of [-1,1])k.box(p,roof+.07,v+side*width*.49,len,.32,.13,'dark',{y:yaw});
    }
    let n=0;
    for(let u=row[0][0]+2;u<row.at(-1)[0];u+=7.75){
      const [a,b]=section(row,u), mid=(a+b)/2;
      const v=i===0?a+1.6:i===3?a+.66:mid;
      if(nearStairs(u,v))continue;
      const y=u< -8?Y(u,v):deckY(t,u,i)-base;
      const h=roof-y;
      k.round(u,y+h/2,v,.17,h,'teal');
      k.round(u,y+.46,v,.26,.91,'dark');
      k.round(u,roof-.23,v,.32,.37,'dark');
      k.box(u,roof-.2,mid,.13,.2,b-a,'dark');
      for(const side of [-1,1])k.box(u,roof-.54,v+side*.61,.105,.1,1.48,'teal',{x:-side*.52});
      k.box(u,roof-.35,mid,2.4,.09,.22,'lamp');
      k.light(u,y,mid,7,5.6);
      if(n%3===0) {
        const offset=i===0?-2.68:2.52;
        k.box(u+1.14,roof-.43,mid+offset,.045,.8,.045,'steel');
        k.both(u+1.14,roof-1.09,mid+offset,1,.92,Math.PI/2,120,plate([String(i+1)]),'p'+i);
        const label=mid+(i===0?1.27:i===3?.28:-1.85);
        for(const z of [-1.15,1.15])k.box(u+1.14,roof-.4,label+z,.04,.74,.04,'steel');
        k.both(u+1.14,roof-1.06,label,3.36,.62,Math.PI/2,440,plate(['Brno hlavní nádraží']),'brno');
      }else if(n%3===1){
        const tracks=[['3'],['2','1'],['6','4'],['8']][i];
        for(const [j,num] of tracks.entries()){
          const at=i===0||tracks.length===2&&!j?a+1:b-1;
          k.both(u+.14,roof-.8,at,1.42,.59,Math.PI/2,160,plate(['Kolej  '+num]),'rail'+num);
        }
      }
      n++;
    }
  });
  for(const path of bayRailings){
    for(let i=1;i<path.length;i++){
      const a=local(s,...path[i-1]),b=local(s,...path[i]);
      const dx=b.u-a.u,dz=b.v-a.v,len=Math.hypot(dx,dz);
      const n=Math.ceil(len/2.5),yaw=-Math.atan2(dz,dx);
      for(let j=0;j<=n;j++){
        const u=a.u+dx*j/n,v=a.v+dz*j/n,y=Y(u,v);
        k.box(u,y+.51,v,.063,1.08,.063,'dark');
        if(!j)continue;
        const dy=y-Y(u-dx/n,v-dz/n);
        for(const h of [.48,1])k.box(u-dx/(2*n),y+h-dy/2,v-dz/(2*n),
          Math.hypot(len/n,dy)+.02,.067,.067,'steel',{y:yaw,z:Math.atan2(dy,len/n)});
      }
    }
  }
  // Two south-facing bay platforms. They run diagonally away from the
  // through lines, directly under the mapped roofs of 5 and 6.
  for(const [number,x,z] of [[5,61211.55,93606.1],[6,61199.5,93601.9]]){
    const u0=(x-s.x)*s.c+(z-s.z)*s.s,v0=(z-s.z)*s.c-(x-s.x)*s.s;
    const a=Math.atan2(.94*s.c+.34*s.s,-.34*s.c+.94*s.s);
    const pos=d=>[u0+d*Math.cos(a),v0+d*Math.sin(a)];
    for(let n=0;n<16;n++){
      const [u,v]=pos(n*8+4),y=Y(u,v);
      k.box(u,y+4.63,v,8.06,.22,6.1,'soffit',{y:-a});
      k.round(u,y+2.28,v,.17,4.56,'teal');
      k.box(u,y+4.42,v,2.6,.1,.22,'lamp',{y:-a});
      if(n%4===0)k.both(u,y+3.46,v,1.26,.94,Math.PI/2-a,120,plate([String(number)]),'n'+number,.15);
    }
  }
  k.box(102,4.16,-26,15,.24,6.4,'soffit',{y:-.07});
  k.box(221.6,4.28,1.27,7,.23,7,'soffit',{y:.35});
  k.sign(220.8,3.55,1.81,5.8,.7,Math.PI/2-Math.atan2(-.617,.786)+Math.PI,512,
    plate(['←   5     Nástupiště     6   →']));

  // Roofed stairheads, and the pairs of low glazed waiting shelters on
  // Nádražní. The middle island serves both directions.
  for(const [u,v,w,d] of [[37,2,8,11],[3,14.4,10,4.25],[2.5,27.8,11,6.2],[2.5,41.8,11,4.3]]){
    const y=(floorY(t,u,v)??base+Y(u,v))-base;
    k.box(u,y+3.65,v,w,.19,d,'soffit');
    k.box(u,y+3.48,v,w,.12,.32,'lamp');
    for(const sign of [-1,1])for(const dir of [-1,1])
      k.box(u+sign*(w/2-.23),y+1.73,v+dir*(d/2-.2),.16,3.9,.16,'dark');
  }
  for(const [idx,v0] of [13,28,43].entries()){
    for(const u of [28,60]){
      const v=v0+.026*u, y=Y(u,v);
      k.box(u,y+2.81,v,8.64,.15,idx===1?3.7:2.55,'steel',{y:-.026});
      k.box(u,y+2.93,v,8.7,.1,idx===1?3.74:2.6,'dark',{y:-.026});
      k.box(u,y+1.34,v,8.26,2.67,.08,'glass');
      for(const p of [-4,-2,0,2,4]) k.box(u+p,y+1.26,v,.09,3,.1,'dark');
      for(const dir of idx===1?[-1,1]:[idx===0?1:-1]){
        k.sign(u,y+2.44,v+dir*.1,5.75,.39,dir<0?Math.PI:0,416,plate(['Hlavní nádraží'], '#ac2625'),'mhd');
        k.box(u,y+2.73,v+dir*.62,3.9,.055,.16,'led');
        seat(u,y,v+dir*.48);
      }
    }
  }
  for(const [n,u,v] of [[1,66.4,42.4],[2,15.7,30.1],[3,66.5,28.1],[4,16,16.2]]){
    const y=Y(u,v);
    k.box(u,y+1.51,v,.1,3.22,.1,'red');
    k.both(u,y+2.71,v,.76,.8,Math.PI/2,96,plate([String(n)],'#d32029'),'tram'+n);
    k.box(u+1.5,y+.81,v,.58,1.62,.46,'yellow');
    k.box(u+1.5,y+1.19,v+.24,.44,.46,.02,'dark');
  }
  for(const [from,to,v0] of [[4,72,35.42],[5,72,20.78],[9,71,12.19]]){
    for(let u=from;u<to+2.5;u+=2.5){
      const v=v0+.026*u,y=Y(u,v);
      k.box(u,y+.47,v,.06,1.22,.06,'dark');
      if(u>=to)break;
      for(const h of [.45,1.04])k.box(u+1.25,y+h,v+.03,2.53,.06,.055,'steel',{y:-.026});
    }
  }
}
