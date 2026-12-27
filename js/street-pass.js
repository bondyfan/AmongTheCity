// A handover in the opposing lane needs the remaining steering curve. The
// recipient still checks visibility, other traffic and pedestrians every step.
// Only active passes around a known wreck have a row here.
const q=n=>Math.round(n*100);

export function writePasses(frame,passing) {
  const index=new Map();
  frame.rows.forEach(([type,key,gen],i)=>{
    if (!type) index.set(key.replace(/#g-?\d+$/,'')+'#g'+gen,i);
  });
  const result=[];
  for (const [row,m] of passing) {
    const i=frame.rows.indexOf(row), j=index.get(m.hull?.ai?.trip);
    if (i<0 || j==null || i===j) continue;
    result.push([i,j,q(m.x-frame.x),q(m.z-frame.z),q(Math.atan2(m.fx,m.fz)),
      q(m.arc),q(m.shift),q(m.out),q(m.back),q(m.end),q(m.lo),q(m.hi),+!!m.tight]);
    if (result.length===12) break;
  }
  if (result.length) frame.passes=result;
}

export function readPasses(frame,cars) {
  if (!Array.isArray(frame.passes) || frame.passes.length>12) return;
  for (const row of frame.passes) {
    if (!Array.isArray(row) || row.length!==13 || !row.every(Number.isSafeInteger)) continue;
    const [i,j,x,z,h,arc,shift,out,back,end,lo,hi,tight]=row;
    const a=frame.rows[i], b=frame.rows[j];
    if (a?.[0]!==0 || b?.[0]!==0 || i===j) continue;
    const m=cars.get(a[1]), target=cars.get(b[1]);
    if (!m || m.gen!==a[2] || m.impact || target?.impact!==-1 || target.gen!==b[2] ||
        Math.hypot(a[3]-x,a[4]-z)>7000 || Math.hypot(b[3]-x,b[4]-z)>7000 ||
        Math.abs(h)>315 || arc<0 || arc>a[7]+150 || arc<a[7]-end-150 ||
        Math.abs(shift)<20 || Math.abs(shift)>800 || out<200 || back<=out ||
        end<back+200 || end>6500 || lo>0 || hi<0 || lo< -1600 || hi>1600 ||
        (tight!==0 && tight!==1)) continue;
    m.pass={trip:b[1].replace(/#g-?\d+$/,'')+'#g'+b[2],x:frame.x+x/100,z:frame.z+z/100,
      fx:Math.sin(h/100),fz:Math.cos(h/100),arc:arc/100,side:Math.sign(shift),shift:shift/100,
      out:out/100,back:back/100,end:end/100,d:m.arc-arc/100,lo:lo/100,hi:hi/100,
      tight:!!tight,moving:true,signal:1.4};
  }
}
