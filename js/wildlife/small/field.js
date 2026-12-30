// The grass snake's yellow collar stays just behind the head. Wave phases
// travel from neck to tail, with adjacent joints sharing each cross section.
export function snake(s) {
  const cream=0xf6da85,dark=0x25251e,olive=0x6a6a4b;
  const joints=[],rings=[];
  for(let i=0;i<11;i++) joints.push(s.pivot([330-i*68,18,0]));
  for(let i=0;i<=40;i++) {
    const r=4.25*Math.min(i,4,1+i*.36);
    rings.push([-350+i*17,.95*r+1,r,r]);
  }
  rings.push([345,19,17,22],[368,19,12,16],[376,18,0,0]);
  s.joint=x=>{
    const f=Math.max(0,Math.min(10,(330-x)/68)),i=Math.floor(f);
    return [joints[i],joints[Math.min(10,i+1)],f-i];
  };
  s.hull(rings,(i,c,u,j)=>c<-.6?cream:i===39?cream:i===38 || (i+j*2)%7===0?dark:olive,10);
  for(const z of [-18,18]) s.oval(351,24,z,4,4,4,dark,6);
  return (bones,t,stride,energy)=>{
    for(let i=0;i<joints.length;i++) {
      const bone=bones[joints[i]],a=stride-i*.86;
      bone.position.z=.036*Math.sin(a)*(.65+.35*energy);
      bone.rotation.y=-.34*Math.cos(a);
    }
  };
}

export function insect(s,kind) {
  const wing=kind==='butterfly';
  const legs=[],dark=0x33231a;
  s.oval(0,8,0,17,wing?2:4,3,wing?dark:0x7f972e,7);
  for(const k of [-1,1]) {
    s.limb([13,9,k],[24,17,6*k],.65,dark,4);
    s.oval(12,10,k*2,2,2,2,dark,6);
    s.joint=s.pivot([0,8,0]);
    legs.push({k,id:s.joint});
    if(wing) {
      // Paired fore and hind wings with black margins and cream eyespots.
      for(const [x,z,r] of [[7,19,18],[-10,15,12]]) {
        s.oval(x,8,k*z,r,1.3,r,dark,10);
        s.oval(x,8,k*(z-2),r*.82,1.6,r*.77,0xf39224,10);
        s.oval(x+3,8,k*(z+r*.6),2.6,1.9,2.4,0xffedc1,6);
      }
    } else {
      s.limb([-6,7,3*k],[-15,18,9*k],3,0x69762c,6);
      s.limb([-15,18,9*k],[0,1,13*k],1.3,0xa64a1c,5);
      s.limb([10,8,2*k],[6,1,10*k],1,0x809321,5);
    }
    s.joint=0;
  }
  return (bones,t,stride,energy)=>{
    for(const {k,id} of legs) {
      if(wing) bones[id].rotation.x=-k*(.43+.83*Math.sin(t*46));
      else bones[id].rotation.z=-1.24*energy;
    }
  };
}
