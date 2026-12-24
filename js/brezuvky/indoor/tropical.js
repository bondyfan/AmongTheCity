import { ivy } from './fittings.js';
import { LIMESTONE,LEAF,STREAM,SPRAY,WOOD } from './studio.js';

const {sin,cos,PI}=Math;
// Build connected grids in the static room batch, including thin two-sided
// foliage. Preserve a shared normal at each fold instead of flat triangles.
export function patch(k,n,m,point,color,finish,double=false,separate=false) {
  const pos=[],index=[],g=new k.T.BufferGeometry();
  for(let j=0;j<=m;j++)for(let i=0;i<=n;i++) {
    pos.push(...point(i/n,j/m));
    if(i<n && j<m && (!separate || i%2===0)) {
      const a=i+j*(n+1),b=a+n+1;
      index.push(a,a+1,b,b,a+1,b+1);
    }
  }
  g.setAttribute('position',new k.T.Float32BufferAttribute(pos,3));
  g.setIndex(index);
  g.computeVertexNormals();
  if(double)g.setIndex([...index,...index.reverse()]);
  k.add(g,0,0,0,1,1,1,color,finish);
  g.dispose();
}

const greens=[0x33662b,0x679333,0x39602a,0x51752a,0x2d6839];
function crown(k,x,y,z,size,count,feathered) {
  const {random}=k;
  for(let i=0;i<count;i++) {
    const a=2.4*i+random()*.3,c=cos(a),s=sin(a);
    const length=size*(.66+.36*random()),lift=.32+.84*i/count;
    const droop=feathered?1.32:.76;
    const spine=t=>[x+c*t*length,y+length*t*(lift-droop*t*.86),z+s*t*length];
    const color=greens[i%5];
    if(!feathered) {
      patch(k,2,9,(u,t)=>{
        const [X,Y,Z]=spine(t),v=(u-.5)*length*(.01+.32*Math.pow(sin(PI*t),.77));
        return [X-s*v,Y-.44*Math.abs(v),Z+c*v];
      },color,LEAF,true);
      continue;
    }
    // Long arched rachis, individual hanging pinnae with staggered tips.
    patch(k,1,12,(u,t)=>{
      const [X,Y,Z]=spine(t),w=(u-.5)*.043*(1.12-t);
      return [X-w*s,Y,Z+w*c];
    },0x728442,LEAF,true);
    for(const dir of [-1,1]) {
      const n=26;
      patch(k,n*2,3,(u,v)=>{
        const j=Math.round(u*n*2),i=Math.floor(j/2),edge=j%2;
        const t=.065+.915*(i+edge*(1-v*.9))/n;
        const [X,Y,Z]=spine(t);
        const mid=Math.sin(PI*(.108+.83*t));
        const w=dir*length*v*(.04+.103*mid);
        const dx=v*length*(.084+.125*t);
        return [X-s*w+c*dx,Y-length*v*v*(.124+.186*mid+.03*sin(i*3))-v*.024*edge,Z+c*w+s*dx];
      },greens[(i+(dir===1?2:0))%5],LEAF,true,true);
    }
  }
}

function palm(k,x,y,z,height,lean,reach) {
  const at=t=>[x-lean*t*(1.72-.72*t),y+t*height,z+.38*t];
  patch(k,12,52,(u,t)=>{
    const [X,Y,Z]=at(t),a=2*PI*u;
    const r=(.145-.047*t)*(.95+.092*cos(t*52*PI)+.05*sin(a*5+12*t));
    return [X+r*cos(a),Y,Z-r*sin(a)];
  },0x845d39,WOOD);
  for(let i=0;i<8;i++) {
    const [X,Y,Z]=at(.94+i*.007);
    k.cone(X,Y,Z,.145,.38,.14,0x51441f,WOOD,.51,i*2.4);
  }
  crown(k,...at(1),reach,15,true);
}

export function planter(k,x,z,y,h) {
  k.pot(x,y+.122*h,z,.37*h,.244*h,.37*h,0x995035);
  k.pot(x,y+.23*h,z,.407*h,.045*h,.407*h,0xbd6c44);
  k.cyl(x,y+.258*h,z,.363*h,.015,.363*h,0x3c291f);
  k.block(x,z,h*.32,h*.32,y+h*.54,y);
  for(let i=0;i<5;i++) {
    const a=i*2.4,xx=x+.139*h*sin(a),zz=z+.139*h*cos(a),yy=y+h*(.38+i*.096);
    k.rod(x,y+.22*h,z,xx,yy,zz,.015*h,0x476233,0);
    crown(k,xx,yy,zz,h*(.341+.09*k.random()),6,false);
  }
}

function ledge(k,x,y,z,r,h,d,tint) {
  const seed=k.random()*19;
  patch(k,19,12,(u,v)=>{
    const a=u*2*PI,b=PI*(v-.5);
    const taper=Math.pow(Math.max(.001,cos(b)),.37);
    const noise=sin(a*16+seed+v*22)*cos(7*a-v*8);
    const w=taper*(.97+.153*sin(3*a+seed+v)+.093*cos(5*a+7*v)+.079*noise+.064*sin(9*a+seed));
    return [x+r*w*cos(a)+.21*h*sin(b),y+h*(sin(b)+.21*w*sin(4*a+seed)+.066*noise*taper),z-d*w*sin(a)+.186*h*cos(seed)*sin(b)];
  },tint,LIMESTONE);
}

function cascade(k) {
  // Winding runnel in the limestone, ending at a projecting lip. The final
  // sheet follows a ballistic arc. Foam and droplets share its impact centre.
  const path=[
    [25.87,2.411,4.79],[25.56,2.291,4.22],[25.26,1.996,3.98],
    [24.99,1.764,3.51],[24.869,1.671,3.03],[24.741,1.604,2.905]
  ];
  const curve=new k.T.CatmullRomCurve3(path.map(p=>new k.T.Vector3(...p)));
  const v=new k.T.Vector3();
  for(const s of [-1,1]) {
    patch(k,6,36,(u,t)=>{
      curve.getPoint(t,v);
      const a=u*PI,w=.279+.139*t;
      return [v.x+s*(w+.125*cos(a)),v.y-.105+.212*sin(a)+.045*sin(t*24),v.z+s*.18*t];
    },0xb79a77,LIMESTONE,true);
  }
  patch(k,8,36,(u,t)=>{
    curve.getPoint(t,v);
    const w=u-.5;
    return [v.x+w*(.561+.29*t),v.y+.03*sin(t*37+u*3),v.z+w*.36*t];
  },0xaedcdb,STREAM,true);
  for(let j=0;j<11;j++) {
    const f=j/10-.5,dx=.91+k.random()*.21;
    patch(k,3,14,(u,t)=>{
      const w=f+.188*(u-.5);
      return [24.619+w*(.91+t*.27)-dx*t,1.604-1.566*t*t-.017*t,
        2.905+w*(.548+t*.582)-.561*t+.029*sin(14*t+j)];
    },j%3?0xb7e6ea:0x739ca4,STREAM,true);
  }
  for(let j=0;j<69;j++) {
    const a=j*2.4,r=k.random()**.63*.69;
    k.ball(23.752+r*cos(a),.073,2.335+.68*r*sin(a),.107+.132*k.random(),.068,.142,0xdcf6f7,SPRAY);
  }
}

export function rainforest(k) {
  // Continuous cliff with overhangs behind the watercourse.
  patch(k,83,32,(u,t)=>{
    const z=-.43+6.78*u;
    const height=2.22+.613*sin(4.41*u)+.423*sin(9.81*u+.64)+.17*sin(37*u);
    const x=24.83+.841*t+.257*sin(z*2.3+t*4)+.101*sin(31*t+z)+.11*k.random();
    return [x,t*height+.049*k.random()-.09,z];
  },0xa88b69,LIMESTONE,true);
  const colors=[0xab9478,0x88715e,0xc0a37a,0x695444,0xb49b7d];
  for(let i=0;i<7;i++)for(let j=0;j<4;j++) {
    const y=.148+j*(.489+.272*k.random()),z=.007+i*.914+.184*sin(j+i);
    const x=25.623+j*.209+.184*sin(i*5+j)+(i<2?.267:0);
    ledge(k,x,y,z,.71+.376*k.random(),.421+.392*k.random(),.832+.243*k.random(),colors[(i+2*j)%5]);
    if((i+j)%2 && j>0)crown(k,x-.8,y+.451,z,.434+.143*k.random(),13,false);
  }
  for(const [x,y,z,w,h,d] of [[25.67,2.52,5.51,.91,.523,.98],[25.33,1.43,2.97,.78,.26,.9],
    [24.58,1.87,1.39,.69,.455,1.089],[25.64,2.744,1.059,1.14,.42,1.65],
    [25.168,.446,.789,.89,.596,.991],[24.83,.37,4.6,.69,.431,1.33]])
    ledge(k,x,y,z,w,h,d,0xc0a17a);
  for(const [x,y,z,r,h,d] of [[25.408,1.383,5.521,.91,1.486,.738],[25.56,1.836,4.913,.717,1.302,.684],
    [25.493,1.743,3.892,.769,1.213,.689],[25.161,1.198,1.954,.774,1.157,.648],
    [25.067,1.01,1.222,.75,1.21,.935],[24.813,.626,4.768,.729,.953,.447]]) {
    ledge(k,x,y,z,r,h,d,0xaf9070);
    crown(k,x-.52,y+h*.89,z,.594,12,false);
    ivy(k,x-.817,y+h*.646,z+.114,.663);
  }
  for(let i=0;i<13;i++) {
    const z=4.926+.919*sin(i*2.39),y=.214+.185*i;
    ledge(k,24.928+.057*sin(i*3),y,z,.289+.186*k.random(),.453,.454,colors[i%5]);
  }
  for(let i=0;i<13;i++)ledge(k,20.23+i*.306,.093,-1.47-.459*sin(i/12*PI),
    .42,.126+k.random()*.16,.34,colors[i%5]);
  for(const [x,y,z] of [[25.28,2.83,5.29],[25.01,2.83,4.86],[24.33,2.16,1.05],
    [24.737,.801,4.39],[24.45,1.038,1.16],[25.36,2.885,2.011],[25.33,1.36,5.57]])
    crown(k,x,y,z,.754,16,false);
  for(const [x,y,z] of [[24.249,1.177,4.714],[25.131,3.239,5.146],[24.35,1.877,1.811],[24.485,2.52,5.56],
    [25.37,2.393,2.623],[24.19,.47,.165]])crown(k,x,y,z,.633,13,false);
  palm(k,25.362,1.72,.451,3.44,1.36,2.15);
  palm(k,25.221,1.28,.816,2.403,.627,1.563);
  cascade(k);
  k.block(25.708,2.836,2.006,6.942,3.12);
  k.light(24.77,2.54,.9,.51,1.404);
  k.light(24.42,.51,1,.41,.42,1);
  return k.flush('Vápencová stěna, kaskáda a palmy');
}
