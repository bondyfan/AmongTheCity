// Short raised lettering shares the visitor's batches, with no textures or
// sign meshes that could outlive a visit. Each stroke is in a 5 by 7 cell.
const glyphs={
  R:[[0,0,1,7],[1,6,3,1],[4,4,1,2],[1,3,3,1],[2,2,1.3,1],[3,1,1.3,1],[4,0,1,1]],
  E:[[0,0,1,7],[1,6,4,1],[1,3,3,1],[1,0,4,1]],
  C:[[0,1,1,5],[1,6,4,1],[1,0,4,1]],
  P:[[0,0,1,7],[1,6,3,1],[4,4,1,2],[1,3,3,1]],
};

export function reception(put,scale,dir,c) {
  const size=scale/65;
  put(0,0,0,scale,.23*scale,.036,c.metal,'enamel');
  put(0,-.107*scale,.021,scale,.018*scale,.012,c.accent,'brushed');
  const paint=(x,y,w,h,col=0xffecd4)=>put(x*size,y*size,.024,w*size,h*size,.011,col,'white');
  Array.from('RECEPCE').forEach((ch,i)=>{
    const start=(i-3)*7-2.5-dir*7.5;
    for(const [x,y,w,h] of glyphs[ch]) paint(start+x+w/2,y-3.5+h/2,w,h);
  });
  if (dir) {
    paint(dir*22,0,10,1.4,c.accent);
    for(let i=1;i<=4;i++) for(const side of [-1,1])
      paint(dir*(27-i),side*i,1.65,1.25,c.accent);
  }
}

// Interior leaves fold back over the wall. Measure the actual casing output
// so that clipped doorways without a leaf don't lose usable wall space.
function freePanel(w,yaw,leaves) {
  const c=Math.cos(yaw), s=Math.sin(yaw);
  let a=-w.hx, b=w.hx;
  for (const leaf of leaves) {
    const dx=leaf.x-w.x,dz=leaf.z-w.z;
    const t=dx*s+dz*c-w.hz, x=dx*c-dz*s;
    if (t<0 || t>.18 || Math.abs(Math.cos(yaw-leaf.yaw))<.99) continue;
    if (x<0) a=Math.max(a,x+leaf.hx+.09);
    else b=Math.min(b,x-leaf.hx-.09);
  }
  const u=(a+b)/2;
  return {x:w.x+u*c,z:w.z-u*s,hx:(b-a)/2,hz:w.hz};
}

// Pick a real, uninterrupted panel facing the street entrance. Only decorate
// the office side of opaque partitions, never windows, gaps or lift doors.
export function officeWalls(plan,fi,walls,work,items,c) {
  const e=plan.entrance, desk=work.find(b=>b.propType==='reception');
  const base=plan.floors[fi].y, partitions=walls.filter(w=>w.kind==='wall' && w.hz>.055);
  const leaves=items.filter(b=>b.style==='veneer' && b.hy>.9 && b.hz<.05);
  const used=new Set();
  function mount(b,yaw,y) {
    const cs=Math.cos(yaw), sn=Math.sin(yaw);
    return (u,h,v,w,t,d,col,style)=>{
      items.push({x:b.x+cs*u+sn*(b.hz+v),y:base+y+h,z:b.z-sn*u+cs*(b.hz+v),
        hx:w/2,hy:t/2,hz:d/2,yaw,col,style});
    };
  }
  if (!fi && e && desk) {
    const yaw=Math.atan2(e.nx,e.nz);
    const mat={x:e.x-e.nx*1.1,z:e.z-e.nz*1.1,y:base+.019,hx:Math.min(.735,e.w*.37),
      hy:.006,hz:.55,yaw,col:0x313739,style:'rubber'};
    if (plan._foot(mat.x,mat.z,.96)) items.push(mat);
    let best,host,score=Infinity,angle;
    for (const w of partitions) {
      if (w.hx<.58) continue;
      const s=Math.sin(w.yaw), cs=Math.cos(w.yaw), dot=s*e.nx+cs*e.nz;
      if (Math.abs(dot)<.93) continue;
      const facing=dot<0?w.yaw+Math.PI:w.yaw;
      const panel=freePanel(w,facing,leaves);
      if (panel.hx<.58) continue;
      const dx=e.x-panel.x,dz=e.z-panel.z;
      const along=e.nx*dx+e.nz*dz, offset=Math.abs(e.nz*dx-e.nx*dz);
      if (along<1.6 || along>10 || offset>2.25) continue;
      const metric=along+offset*4;
      if (metric<score) { best=panel; host=w; score=metric; angle=facing; }
    }
    if (best) {
      used.add(host);
      const put=mount(best,angle,1.48);
      const dir=Math.sign((desk.x-e.x)*Math.cos(angle)-(desk.z-e.z)*Math.sin(angle));
      reception((x,y,z,...args)=>put(x,y,z+.035,...args),Math.min(1.38,best.hx*2-.08),dir,c);
    }
  }
  for(const b of work) {
    if (b.propType!=='desk') continue;
    const cs=Math.cos(b.yaw),sn=Math.sin(b.yaw);
    const host=partitions.find(w=>{
      if (used.has(w) || w.hx<.5 || Math.abs(Math.cos(w.yaw-b.yaw))<.99) return false;
      const dx=b.x-w.x,dz=b.z-w.z, depth=sn*dx+cs*dz;
      return depth>.48 && depth<.94 && Math.abs(cs*dx-sn*dz)<.5;
    });
    if (!host) continue;
    const panel=freePanel(host,b.yaw,leaves);
    if (panel.hx<.5) continue;
    used.add(host);
    const put=mount(panel,b.yaw,1.55);
    const width=Math.min(panel.hx*2-.11,1.28);
    if(b.office.variant%3===0) {
      put(0,0,.044,width,.675,.066,c.metal,'enamel');
      put(0,0,.08,width-.062,.615,.024,0xefecdf,b.office.variant%2?'lake':'print');
    } else {
      for(let j=0;j<4;j++) {
        const colour=[c.cloth,c.cloth,c.accent,0x899793][(j+b.office.variant)%4];
        put((j-1.5)*width/4,0,.055,width/4-.016,.74,.075,colour,'fabric');
      }
    }
  }
  // Island desks leave the side walls bare. Locate a run of solid returns
  // along the work room itself. Each panel fits a single surviving host.
  for (const r of plan.floors[fi].rooms) {
    if (r.kind!=='office' || (r.u1-r.u0)*(r.v1-r.v0)<24) continue;
    const f=plan.fr, u=(r.u0+r.u1)/2, v=(r.v0+r.v1)/2;
    const x=f.cx+f.ux*u+f.vx*v, z=f.cz+f.uz*u+f.vz*v;
    const candidates=[];
    for (const wall of partitions) {
      if (wall.hx<.58 || wall.top<base+2.17 || wall.hz>.11) continue;
      const du=(wall.x-x)*f.ux+(wall.z-z)*f.uz, dv=(wall.x-x)*f.vx+(wall.z-z)*f.vz;
      if (Math.abs(Math.abs(du)-(r.u1-r.u0)/2)>.02 || Math.abs(dv)+wall.hx>(r.v1-r.v0)/2+.02 ||
          Math.abs(Math.cos(wall.yaw-f.yaw))>.02) continue;
      const yaw=wall.yaw+((x-wall.x)*Math.sin(wall.yaw)+(z-wall.z)*Math.cos(wall.yaw)<0?Math.PI:0);
      const panel=freePanel(wall,yaw,leaves);
      if (panel.hx<.55 || work.some(b=>{
        const dx=b.x-wall.x,dz=b.z-wall.z;
        return dx*Math.sin(yaw)+dz*Math.cos(yaw)>0 && dx*dx+dz*dz<1.36**2;
      })) continue;
      candidates.push({panel,yaw,dv,du});
    }
    candidates.sort((a,b)=>Math.abs(a.dv)-Math.abs(b.dv));
    const best=candidates[0];
    if (!best) continue;
    const row=candidates.filter(a=>Math.abs(a.du-best.du)<.02 && Math.abs(a.dv-best.dv)<1.65);
    for (const a of row) {
      const put=mount(a.panel,a.yaw,1.63);
      const width=Math.min(1.34,2*a.panel.hx-.095);
      if (a===best) {
        put(0,0,.043,width,.94,.06,c.metal,'enamel');
        put(0,0,.077,width-.04,.90,.017,0xeee7d9,'enamel');
        put(0,0,.09,width-.16,.77,.011,0xffffff,fi%2?'print':'lake');
      } else {
        put(0,0,.038,width,.934,.052,c.cloth,'fabric');
        for(let i=0;i<11;i++) put((i-5)*width/11,0,.078,.044,.934,.031,c.wood,'veneer');
      }
    }
  }
}
