import * as T from 'three';
import { ease, group, tau } from './studio.js';

// Coordinates are in the mapped apartment's door frame (panel-home.js).
// Keep the rolled lip, inner wall and handle mounts at close-up scale.
function saucepan({lathe,ring,tube,oval}) {
  const edge=0xdde1e0, steel=0x9eabae, at=[0,0,0];
  lathe(0x592722,at,[[0,0],[.143,0],[.169,.005],[.185,.016],[.191,.031],
    [.193,.042],[.193,.186],[.195,.191],[.19,.192],[.185,.166],[.18,.044],[0,.025]],.75,80);
  lathe(steel,at,[[.193,.182],[.196,.186],[.198,.19],[.199,.193],[.197,.197],
    [.194,.199],[.191,.199],[.187,.197],[.185,.194],[.185,.139]],.71,80);
  ring(edge,[0,.198,0],.193,.0018,undefined,1,80);
  ring(steel,[0,.009,0],.174,.004,undefined,.8,64);
  for(const s of [-1,1]) {
    const rail=t=>[s*(.185+.085*Math.sin(Math.PI*t)),.126+.018*Math.sin(Math.PI*t),.057*Math.cos(t*Math.PI)];
    tube(steel,Array.from({length:11},(_,i)=>rail(i/10)),.011,12);
    for(const z of [-.055,.055]) {
      oval(edge,[s*.181,.126,z],[.011,.019,.017],undefined,.66);
      oval(steel,[s*.176,.126,z],[.007,.007,.007],undefined,.86);
    }
  }
}

function reflection(p,n) {
  const angle=Math.atan2(n.x,n.z);
  const slit=(a,width)=>Math.exp(-(((angle-a)/width)**2));
  return .69+1.6*slit(-1.48,.46)+4.8*slit(-2.01,.085)+2.8*slit(-2.19,.068)
    +.64*Math.abs(n.y)+.65*Math.sin(16*p.y);
}

const level=.165, scale=.77;
const raised=.159, liftRadius=.102, liftAngle=-1.94;
const release=1.59, clearance=(raised-.015)*scale-.039;
const impact=release+Math.sqrt(2*clearance/9.81);
const dropX=Math.sin(liftAngle)*liftRadius+.014/scale;
const dropZ=Math.cos(liftAngle)*liftRadius+.012/scale;

// Integral of a smooth speed ramp. Pause the circling hand during the
// call, then take up the stirring again without reversing the current.
function ramp(t,start,duration) {
  const u=(t-start)/duration;
  if(u<=0) return 0;
  if(u>=1) return duration*(u-.5);
  return duration*u**3*(1-.5*u);
}

function surface(art,pot) {
  // The lens stays outside the window. Keep enough samples for a wave
  // at this projected size without rebuilding a macro shot every frame.
  const spokes=art.mobile?32:48, rings=art.mobile?12:18;
  const g=new T.PlaneGeometry(1,1,spokes,rings);
  const position=g.attributes.position;
  const tint=new T.BufferAttribute(new Float32Array(position.count*3),3);
  g.setAttribute('color',tint);
  const coords=[];
  for(let j=0;j<=rings;j++) for(let i=0;i<=spokes;i++) {
    const a=i*tau/spokes, r=j*.187/rings;
    const x=r*Math.sin(a), z=r*Math.cos(a);
    coords.push([x,z,a,r,Math.hypot(x-dropX,z-dropZ)]);
    g.attributes.normal.setXYZ(coords.length-1,0,1,0);
  }
  const broth=art.mesh(pot,'Goulash',g,art.paint({map:art.finishes.oil,vertexColors:true}));
  broth.frustumCulled=false;
  position.setUsage(T.DynamicDrawUsage);
  tint.setUsage(T.DynamicDrawUsage);
  g.attributes.uv.setUsage(T.DynamicDrawUsage);
  // A crest in front of the wooden bowl, a furrow trailing it and
  // smaller convection waves. Re-evaluated in material coordinates.
  return (time,angle,reach,contact,elapsed) => {
    const wave=ease(elapsed,0,.03)*(1-ease(elapsed,.12,.43));
    for(let i=0;i<coords.length;i++) {
      const [x,z,a,r,dist]=coords[i];
      const radial=(r-reach)*23, local=a-angle;
      const flow=a-angle*(.54-r*1.6)+.19*Math.sin(40*r-time*2);
      g.attributes.uv.setXY(i,.5+Math.sin(flow)*r*2.5,.5+Math.cos(flow)*r*2.5);
      const crest=contact*Math.min(1,r*24)*Math.exp(-radial*radial) *
        (Math.exp(11*(Math.cos(local-.41)-1))-.61*Math.exp(4*(Math.cos(local+.58)-1)));
      const wake=wave && wave*Math.exp(-(((dist-.51*elapsed)/.022)**2));
      const ripples=Math.sin(128*r-6*time+Math.sin(76*x+5*time))*.56 +
        .4*Math.cos(x*124-z*77-time*4)+wake;
      const shade=1-.43*ease(r,.147,.187)-.38*contact*Math.exp(-radial*radial+6*(Math.cos(local)-1));
      const pool=(.73+.129*Math.cos(a*4+r*65-angle*1.6)+.13*ripples + .38*crest)*shade;
      const glare=Math.max(0, ripples+.32*crest-.63)**2;
      position.setXYZ(i,x,level+.003*ripples+.019*crest,z);
      tint.setXYZ(i,.68*pool+glare*3.3,.092*pool+glare*2.8,.019*pool+glare*1.68);
    }
    position.needsUpdate=tint.needsUpdate=g.attributes.uv.needsUpdate=true;
  };
}

function vegetables(art,pot) {
  // Different angular speeds across the saucepan. Keep the centre clear
  // of the spoon's path, with chunks carried around its outer edge.
  const piece=new T.SphereGeometry(1,10,7);
  const coords=piece.attributes.position;
  const cut=x=>Math.sign(x)*Math.abs(x)**.51;
  for(let i=0;i<coords.count;i++) {
    const x=coords.getX(i), y=coords.getY(i), z=coords.getZ(i);
    const salt=1+.106*Math.sin(17*x+12*z+9*y);
    coords.setXYZ(i,cut(x)*salt,cut(y)*salt,cut(z)*salt);
  }
  piece.computeVertexNormals();
  const herbs=[0x47612a,0x293f18,0x4c692a,0x79883c];
  return [.036,.121,.159].map((r,k)=>{
    const pieces=art.batch(pot,'Vegetables',({add,dot,ring})=>{
      const count=[10,28,32][k];
      for(let i=0;i<count;i++) {
        const a=(i+.28*Math.sin(24*i))*tau/count+k, d=r+.017*Math.sin(13*i);
        const x=d*Math.sin(a), z=d*Math.cos(a);
        const p=[x,-.008+.005*Math.cos(21*i),z];
        const w=.013+.005*Math.sin(83*i);
        if(i%3!==0) add(piece,[0x893116,0x96331a,0xbb6f2c,0x61210e,0xc58245,0x983916][i%6],
          p,[w,.011,.014],[.27,a+.7,.33],.68);
        if(i%7===0) ring(0xc4884a,[x,.003,z],.005,.0007,undefined,.39,10);
        for(let j=0;j<(i%4);j++)
          dot(herbs[(i+j)%4],[x+.009*Math.sin(j*5),.004+.002*Math.cos(i),z-.011*Math.cos(j)],
            [.0035+.002*Math.sin(a),.001,.002],[.11,a*(3+j),.24],.29);
      }
    });
    return (t,a)=>{
      pieces.rotation.y=.5*a/(1+k*.6)+.12*t;
      pieces.position.y=level+.002*Math.sin(5*t+k);
      pieces.rotation.z=.023*Math.cos(4*t+k);
    };
  });
}

function heat(art,pot) {
  const steam=[];
  for(let i=0;i<(art.mobile?6:10);i++) {
    const mist=art.paint({map:art.finishes.vapor,color:0xfff8ec,transparent:true,
      side:T.DoubleSide,forceSinglePass:true,depthWrite:false});
    const puff=art.mesh(pot,'Steam',art.plane,mist);
    puff.renderOrder=6;
    steam.push(puff);
  }
  const bubbles=Array.from({length:art.mobile?3:5},(_,i)=>
    art.batch(pot,'Simmer',({oval,dot})=>{
      oval(0xff943b,[0,0,0],[1,.85,1],undefined,.36);
      dot(0xffdfaa,[-.34,.66,.28],[.245,.108,.19]);
    }));
  return time=>{
    steam.forEach((p,i)=>{
      const h=(time*(.79+.085*(i%3))+i*.38196)%1;
      const width=.087+.26*h;
      p.position.set(.112*Math.sin(i*37)+h*(.065*Math.sin(7*h+time*3+i%3)-.19),
        .18+.59*h,.051+.054*Math.cos(i*13)+.085*h*h);
      p.scale.set(width,width*1.56,1);
      p.rotation.set(.18,.19,.39*Math.sin(i+time*3));
      p.material.opacity=Math.sin(Math.PI*h)**.73*(art.mobile ? .68 : .51);
    });
    bubbles.forEach((b,i)=>{
      const h=(time*2.7+.38196*i)%1;
      b.position.set(.139*Math.sin(i*5.2),level+.002,.151*Math.cos(i*5.2));
      b.scale.setScalar(.0001+.009*Math.sin(h*Math.PI)**.56);
    });
  };
}

export function stoveAction(art,stage,reduced,unit) {
  const pot=group(stage,'Hob',unit.span/2-1.165,.977,-.57);
  const vessel=group(pot,'Stockpot');
  vessel.scale.setScalar(scale);
  art.shadow(pot,.015,-.003,-.014,.439,.394);
  art.batch(vessel,'Rolled steel and enamel',saucepan,reflection);
  const stir=surface(art,vessel), drift=vegetables(art,vessel), simmer=heat(art,vessel);
  const spoon=group(pot,'Wooden spoon');
  art.batch(spoon,'Beech',({lathe,oval})=>{
    lathe(0xffc686,[0,0,0],[[0,.013],[.012,.025],[.009,.068],[.008,.158],
      [.009,.275],[.011,.305],[.01,.312],[.007,.316],[0,.319]],.23,18);
    oval(0xbb6d32,[0,.003,0],[.031,.045,.009],undefined,.17);
    oval(0xffbf77,[0,.015,0],[.028,.034,.01],undefined,.28);
  },null,art.finishes.handle);
  art.batch(spoon,'Sauce',({oval,dot})=>{
    oval(0xaf310c,[0,-.013,-.004],[.028,.03,.008],undefined,.5);
    dot(0x618328,[.009,-.011,-.013],[.006,.003,.001]);
    dot(0xffb84f,[-.008,-.018,-.012],[.009,.005,.005]);
  });
  const drip=art.batch(pot,'Drop',({oval})=>oval(0xc6350a,[0,0,0],[.004,.008,.004],undefined,.44));
  const grip=new T.Vector3(), axis=new T.Vector3();
  const support=pot.position.clone().add(new T.Vector3(.26*scale,.144*scale,0));
  return t=>{
    const time=reduced?t*.69:t;
    const lift=ease(t,1.03,1.46)*(1-ease(t,1.81,2.34));
    const cycle=t-ramp(t,.84,.48)-1.08+.81*ramp(t,3.54,.87);
    const a=liftAngle+cycle*(reduced ? 3.2 : 5.18)+.21*Math.sin(4*cycle);
    const r=.084+(liftRadius-.084)*lift;
    spoon.position.set(Math.sin(a)*r,level-.015+raised*lift,Math.cos(a)*r).multiplyScalar(scale);
    axis.set(-.38-.13*Math.sin(a),1,-.38-.12*Math.cos(a)).normalize();
    grip.copy(spoon.position).addScaledVector(axis,.222).add(pot.position);
    // At release the spoon is still. Once free, the drop follows gravity
    // independently and seeds a circular wave at the point of impact.
    drip.visible=t>=release-.1 && t<impact;
    const dt=Math.max(0,t-release);
    drip.position.set(dropX*scale,level*scale+clearance-4.905*dt*dt,dropZ*scale);
    drip.scale.setScalar(.05+.95*ease(t,release-.1,release));
    stir(time,a,r,1-ease(lift,.08,.46),t-impact);
    const flow=a-.58*Math.sin(Math.min(1,t/1.26)*Math.PI)+.71*ease(t,1.12,2.08);
    for(const move of drift) move(time,flow);
    simmer(time);
    return {grip,support,spoon};
  };
}
