// All dimensions below are local metres. The caller owns the concrete
// surface, the absolute height range and the shared street shadow caster.
const tint = ([r,g,b],k) => [r*k,g*k,b*k];

export function cabinetMesh(sink,site,h,col,rnd,spec) {
  const {x,y,z,foot} = site;
  const {type,w,d,height,base,paint,polymer,pole} = spec;
  const c=Math.cos(h), s=Math.sin(h);
  const P=(u,a,v)=>[x+c*u+s*v,y+a,z-s*u+c*v];
  const face=(q,rgb)=>sink.quad(...q[0],...q[1],...q[2],...q[3],...rgb);
  const tri=(a,b,c,rgb)=>sink.tri(...a,...b,...c,...rgb);
  // Both outlines run counterclockwise as seen from outside. Join a pair
  // for a folded edge, a step in the base or the pressed rim of a door.
  function join(a,b,rgb) {
    for (let i=0;i<4;i++) {
      const j=(i+1)%4;
      face([a[i],a[j],b[j],b[i]],rgb);
    }
  }
  const ring=(u,v,a,fall=0)=>[P(-u,a,v),P(u,a,v),P(u,a-fall,-v),P(-u,a-fall,-v)];
  const panel=(u,a,b,width,v)=>[
    P(u-width/2,a,v),P(u+width/2,a,v),P(u+width/2,b,v),P(u-width/2,b,v),
  ];
  // Keep the relief distinct even after Float32 conversion in distant tiles.
  const bias = Math.max(.008,2**(Math.floor(Math.log2(Math.max(1,Math.abs(x),Math.abs(z))+2))-23)*1.5);
  const coat=tint(col(paint),.91+.09*rnd(2));
  const shade=tint(coat,.6), lip=tint(coat,1.07);
  const rubber=col(0x343936), dark=col(0x262b2c), zinc=col(0x909795);
  const stone=col(rnd(3)<.5 ? 0x89887f : 0x8c8f89);
  const wide=w>=.79, service=type==='telecom' || type==='control';
  const hw=w/2, hd=d/2;
  const front=hd-.034;
  const plinth=base-.028;

  const sill=ring(hw-.031,front,base);
  if (pole) {
    // Narrow distribution boxes on galvanised steel with a concrete socket.
    const socket=ring(.101,.101,.14);
    const post=ring(.052,.052,.17);
    const neck=ring(.052,.052,plinth);
    join(ring(.101,.101,foot-y),socket,stone);
    join(socket,post,rubber);
    join(post,neck,zinc);
    join(neck,sill,shade);
  } else {
    // Buried concrete with an uneven damp edge and a shadow under the sill.
    const pw=hw-.044, pd=hd-.043;
    const ground=ring(pw,pd,foot-y);
    const damp=ring(pw,pd,plinth*.45);
    for (let i=0;i<4;i++) damp[i][1]+=plinth*(rnd(4+i)-.5)*.24;
    const curb=ring(pw,pd,plinth);
    join(ground,damp,tint(stone,.62));
    join(damp,curb,stone);
    join(curb,sill,rubber);
  }

  const top=height-(type==='pillar' ? .096 : .076);
  const shoulder=ring(hw-.031,front,top);
  const skirt=ring(hw,hd,top+.014);
  const brim=ring(hw,hd,height-.032,.016);
  const lid=ring(hw-.032,hd-.032,height,.016);
  join(sill,shoulder,shade);
  join(shoulder,skirt,tint(coat,.34));
  join(skirt,brim,type==='gas' ? col(0xd3a339) : coat);
  join(brim,lid,lip);
  face(lid,coat);

  const bottom=base+.032, end=top-.028, span=end-bottom;
  const forward=front+.029;
  const ink=forward+bias;
  // Sloped punched louvres. Each row has a dark opening and a return
  // reflecting the daylight. No separate face atlas or transparent glass.
  function vents(u,a,width,n,pitch) {
    const depth=Math.max(bias,.014);
    for (let i=0;i<n;i++) {
      const b=a+i*pitch;
      face(panel(u,b,b+pitch*.45,width,ink),rubber);
      face([P(u-width/2,b+pitch*.45,forward+depth),P(u+width/2,b+pitch*.45,forward+depth),
        P(u+width/2,b+pitch,forward),P(u-width/2,b+pitch,forward)],lip);
    }
  }

  function caution(u,a,r) {
    // Tessellate border, yellow field and bolt in one plane. A second
    // decal a millimetre in front would flicker at Prague's world X.
    const point=(i,j)=>P(u+i*r,a+j*r,ink);
    const L=point(-1,0), R=point(1,0), T=point(0,1.73);
    const l=point(-.74,.15), b=point(.74,.15), t=point(0,1.43);
    // Split each long edge at a bend in the bolt to avoid thin triangles.
    const M=point(-1+.56/1.73,.56), N=point(1-.77/1.73,.77);
    const m=point(-.74*(1.43-.56)/1.28,.56), n=point(.74*(1.43-.77)/1.28,.77);
    const A=point(.052,1.08), B=point(-.27,.56), C=point(-.04,.56);
    const D=point(-.092,.27), E=point(.191,.77), F=point(-.014,.77);
    const yellow=col(0xf6c430);
    for (const q of [[L,R,b,l],[R,N,n,b],[N,T,t,n],[T,M,m,t],[M,L,l,m]]) face(q,dark);
    for (const q of [[l,b,D],[l,D,C],[l,C,B],[l,B,m],[m,B,A],[m,A,t],
                     [b,E,D],[b,n,E],[n,A,E],[n,t,A],[A,F,E]]) tri(...q,yellow);
    for (const q of [[A,B,F],[B,C,F],[F,C,E],[C,D,E]]) tri(...q,dark);
  }

  const count=wide ? 2 : 1;
  const width=(w-.096-(count-1)*.018)/count;
  for (let i=0;i<count;i++) {
    const side=i ? 1 : -1;
    const u=wide ? side*(width+.018)/2 : 0;
    const outer=panel(u,bottom,end,width,front);
    const door=panel(u,bottom+.018,end-.018,width-.038,forward);
    join(outer,door,lip);
    face(door,i===1 ? tint(coat,.96) : coat);

    // Pair of hinge barrels along the outside edge, latch toward the seam.
    const hinge=u+side*(width/2-.012);
    const lock=u-side*(width/2-.071);
    for (const k of [.2,.8]) {
      const a=bottom+span*k, size=Math.min(.092,span*.14);
      const cap=panel(hinge,a-size*.5,a+size*.5,.034,forward+.028);
      join(panel(hinge,a-size*.5,a+size*.5,.038,front),cap,shade);
      face(cap,polymer ? coat : zinc);
    }
    // Leave daylight between the right corner of the warning and the lock.
    const mid=bottom+span*(service ? .49 : .4);
    const pull=service ? Math.min(.14,span*.18) : .074;
    const plate=panel(lock,mid-pull*.5,mid+pull*.5,.056,ink);
    face(plate,rubber);
    face(panel(lock,mid-pull*.29,mid+pull*.29,.024,ink+bias),zinc);
    if (!polymer && rnd(8+i)>.36) {
      const a=bottom+span*.2-.039;
      const start=hinge-side*.033;
      tri(P(start-.015,a,ink),P(start,a-span*.105,ink),
          P(start+.015,a,ink),tint(coat,.74));
    }

    const pitch=Math.min(.038,span*.058);
    const ventWidth=Math.min(.34,width*.62);
    vents(u,bottom+span*.086,ventWidth,service ? 5 : 3,pitch);
    if (service || i) vents(u,end-span*.236,ventWidth,3,pitch);
    if (i===0) {
      if (type==='pillar' || type==='power') {
        caution(u,bottom+.52*span,Math.min(.108,span*.182,width*.269));
      } else if (type==='gas') {
        face(panel(u,bottom+span*.58,bottom+span*.7,ventWidth,ink),col(0xe9bb37));
      }

      // Small enamel manufacturer's plate, a colour tab and stamped lines.
      const a=bottom+span*(service ? .635 : .85);
      const tab=type==='telecom' ? col(0x337892) : type==='control' ? col(0x376454) : col(0x9e4735);
      face(panel(u-.055,a,a+.046,.036,ink),tab);
      face(panel(u+.018,a,a+.046,.11,ink),col(0xe7e6d9));
      for (const j of [0,1]) face(panel(u+.009,a+.009+j*.018,a+.018+j*.018,.073,ink+bias),rubber);
    }
  }
}
