// Distance along a unit ray to a rounded bone. The spherical caps also
// cover parallel rays and shots looking straight down at the top of a head.
function sphere(o,d,a,r) {
  const x=o.x-a.x,y=o.y-a.y,z=o.z-a.z;
  const b=x*d.x+y*d.y+z*d.z,c=x*x+y*y+z*z-r*r;
  if(c<=0) return 0;
  return b>=0 || b*b<c ? Infinity : -b-Math.sqrt(b*b-c);
}

function capsule(o,d,a,b,r) {
  const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z;
  const u=o.x-a.x,v=o.y-a.y,w=o.z-a.z;
  const len=x*x+y*y+z*z, dot=x*d.x+y*d.y+z*d.z;
  const offset=x*u+y*v+z*w;
  const A=len-dot*dot, B=len*(d.x*u+d.y*v+d.z*w)-offset*dot;
  const C=len*(u*u+v*v+w*w-r*r)-offset*offset;
  if(C<=0 && offset>=0 && offset<=len) return 0;
  if(A>1e-10 && B*B>=A*C) {
    const t=(-B-Math.sqrt(B*B-A*C))/A;
    const h=offset+t*dot;
    if(t>=0 && h>=0 && h<=len) return t;
  }
  return Math.min(sphere(o,d,a,r),sphere(o,d,b,r));
}

export function bodyRay(o,d,p,limit,offer,cylinder) {
  if(!p || p.dead || p.carried || p.mesh?.visible===false) return;
  const at=p.mesh?.position;
  const x=at?.x??p.x,y=at?.y??p.y??0,z=at?.z??p.z;
  if(Math.abs(x-o.x)>limit+2 || Math.abs(z-o.z)>limit+2 ||
      Math.abs((x-o.x)*d.z-(z-o.z)*d.x)>2 || Math.abs(y-o.y)>2.6+Math.abs(d.y)*limit) return;
  const c=p.cit??p.body??p.r?.body??p.c;
  const h=(p.headTop??c?.headTop??1.75)*(p.mesh?.scale?.y||1);
  const j=c?.joints?.();
  if(!j?.head) {
    const neck=y+h*.83;
    offer(cylinder(o,d,x,z,.139,neck,y+h),'head');
    offer(cylinder(o,d,x,z,.235,y,neck),'body');
    return;
  }
  const scale=h/1.76;
  // Head pivots at the skull base. Extend along the neck even when the
  // torso leans, a cashier sits down, or a prone fighter faces the street.
  const up=j.head.clone().sub(j.neck??j.chest).normalize();
  const crown=j.head.clone().addScaledVector(up,.095*scale);
  offer(capsule(o,d,j.head,crown,.122*scale),'head');
  let t=capsule(o,d,j.hips,j.chest,.173*scale);
  t=Math.min(t,capsule(o,d,j.upperArmL,j.upperArmR,.105*scale),
    capsule(o,d,j.chest,j.neck??j.head,.085*scale));
  for (const s of ['L','R']) {
    t=Math.min(t,capsule(o,d,j['upperArm'+s],j['lowerArm'+s],.078*scale),
      capsule(o,d,j['lowerArm'+s],j['hand'+s],.066*scale),
      capsule(o,d,j['upperLeg'+s],j['lowerLeg'+s],.1*scale),
      capsule(o,d,j['lowerLeg'+s],j['foot'+s],.078*scale));
  }
  offer(t,'body');
}
