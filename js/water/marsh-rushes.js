import { jitter } from './brook.js';

// Tufts of shorter rushes persist behind the ring of individually shaded
// reeds. Bake them into the soil batch so there is no extra draw per block.
export function rushes(block,winter,positions,rgb,uv,land) {
  function leaf(x,y,z,c,k,u,v) {
    positions.push(x,y,z);
    rgb.push(c[0]*k,c[1]*k,c[2]*k);
    uv.push(u,v);
  }
  const fresh=[.184,.292,.039],olive=[.15,.202,.036],dry=[.45,.319,.117];
  const n=Math.sqrt(block.height.length);
  for(let j=0;j<n-1;j++) for(let i=0;i<n-1;i++) {
    const k=j*n+i;
    if(block.growth[k]<.1 || block.depth[k]>.124) continue;
    const random=s=>jitter(block.x+i,block.z+j,s);
    const tall=block.depth[k]>-.062;
    if(random(401)>(tall?.19:.36)*block.growth[k]*(winter?.42:1)) continue;
    const x=i+.78*random(402),z=j+.78*random(403);
    const root=block.at(block.x+x,block.z+z);
    if(!root || root.depth>.13) continue;
    const h=(.46+random(404)*.49)*(tall?1.26:.7)*(winter?.74:1);
    const y=root.y-.028;
    for(let b=0;b<10;b++) {
      const t=420+b*6,a=2.4*b+random(t),u=Math.cos(a),v=Math.sin(a);
      const r=random(t+1)*.19,s=(.09+.34*random(t+2))*(tall?.86:1);
      const wide=.009+.017*random(t+3),tip=h*(.55+.51*random(t+4));
      const c=winter||random(t+5)<.2?dry:b%2?olive:fresh;
      const at=positions.length/3;
      for(const f of [0,.5]) for(const side of [-1,1]) {
        const d=r+s*f*f,w=side*wide*(1-f);
        leaf(x+d*u-w*v,y+f*tip,z+d*v+w*u,c,.27+1.23*f+side*.08,.5+.03*side,f);
      }
      leaf(x+(r+s)*u,y+tip-s*s*.92,z+(r+s)*v,c,1.08,.5,1);
      land.push(at,at+1,at+2,at+2,at+1,at+3,at+2,at+3,at+4);
    }
  }
}
