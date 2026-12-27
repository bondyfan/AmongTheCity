import { local } from '../../panel-plan.js';

// The ordinary ceiling fixtures still light the centre. Add a task strip in
// deep bays only where an actual ceiling tile covers the work position.
// The room visitor selects from this list using its existing two lights.
export function taskLights({p,floor,top,lids,work,items,lights,walls}) {
  if (!lids.length || top-floor.y<2.32) return;
  for (const b of work) {
    const s=Math.sin(b.yaw), c=Math.cos(b.yaw);
    const x=b.x+s*.36, z=b.z+c*.36;
    if (lights.some(l=>(l.x-x)**2+(l.z-z)**2<3.12**2)) continue;
    const {u,v}=local(p.fr,x,z);
    const room=floor.rooms.find(r=>r.kind==='office' &&
      u>r.u0+.58 && u<r.u1-.58 && v>r.v0+.58 && v<r.v1-.58);
    if (!room || !p._foot(x,z,.64)) continue;
    const over=(a,pad)=>{
      const dx=x-a.x,dz=z-a.z, cs=Math.cos(a.yaw),sn=Math.sin(a.yaw);
      return Math.abs(dx*cs-dz*sn)<a.hx+pad && Math.abs(dx*sn+dz*cs)<a.hz+pad;
    };
    if (!lids.some(a=>over(a,0)) || walls.some(a=>over(a,.61))) continue;
    const warm=b.propType==='counter'||b.propType==='reception';
    items.push({x,y:top-.056,z,hx:.553,hy:.049,hz:.103,yaw:b.yaw,col:0x5d686b,style:'brushed'});
    const lens={x,y:top-.111,z,hx:.53,hy:.024,hz:.084,yaw:b.yaw,
      col:warm?0xffe6c1:0xe9f2fa,style:'diffuser',room};
    items.push(lens);
    lights.push(lens);
  }
}
