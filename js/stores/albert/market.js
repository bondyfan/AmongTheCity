import * as T from 'three';
import { furniture } from '../mcdonalds/materials.js';

// The patterned strip belongs only to fresh produce. Both the ceramic
// inlays and the stock are indexed, coloured vertices in a single draw.
export function marketStock(site,layout,group,lighting,kit) {
  const pos=[],norm=[],col=[],idx=[],{r,D,W}=layout.room;
  const c=layout.lane.c,fl=site.floor+.03,colour=new T.Color();
  const vertex=(x,y,a,nx,ny,nz,shade)=>{
    pos.push(r.u0+x,y+fl,r.v1-a);
    norm.push(nx,ny,nz);
    col.push(colour.r*shade,colour.g*shade,colour.b*shade);
  };
  const fruit=new T.SphereGeometry(1,7,4),p=fruit.attributes.position;
  function item(x,y,a,sx,sy,sz,tint,tone,turn,bend=0) {
    colour.setHex(tint);
    const start=pos.length/3,cos=Math.cos(turn),sin=Math.sin(turn);
    for(let i=0;i<p.count;i++) {
      const nx=p.getX(i),ny=p.getY(i),nz=p.getZ(i);
      const u=nx*sx+bend*nz*nz;
      vertex(x+u*cos+nz*sz*sin,y+ny*sy,a-nz*sz*cos+u*sin,
        cos*nx+sin*nz,ny,cos*nz-sin*nx,tone*(.73+.31*ny+.09*nx));
    }
    for(const k of fruit.index.array)idx.push(k+start);
  }
  const stands=layout.fixtures.filter(f=>f.t==='produce');
  const produce=['jablka','rajcata','brambory','banany'];
  for(const [k,f] of stands.entries()) {
    const d=f.b>c?-1:1;
    // Terraced displays, 2 modules, 4 crates each. Face the centre aisle.
    for(let m=0;m<2;m++)for(let row=0;row<2;row++) {
      const b=f.b+d*(row?-.245:.245),h=.85+row*.19;
      const a=f.a+(m-.5)*1.2;
      const type=(k+m+row)%4;
      const tint=[k%2?0xec4628:0xbad951,0xf43e21,0xe3aa64,0xffd632][type];
      const count=type===3?3:4;
      for(let j=0;j<count;j++)for(let i=0;i<8;i++) {
        const seed=(m*247+k*167+row*71+j*17+i)*7;
        const rand=layout.seed(seed);
        const x=b+(j-(count-1)/2)*.109+.021*(.5-rand);
        const z=a+(i-3.5)*.136+.024*(.5-layout.seed(seed+3));
        if(type===3) {
          item(x,h+.033,z,.038,.041,.087,tint,.83+.4*rand,.18+.38*rand,.037);
        } else {
          const size=.053+.013*rand, y=h+.022+.025*layout.seed(seed+6);
          item(x,y,z,size*.92,size*(type===2?.84:1),size,tint,.73+.56*rand,rand*2);
          if(type<2 && rand<.61) {
            const n=pos.length/3,dx=.04*Math.cos(seed),dz=.04*Math.sin(seed);
            colour.setHex(type?0x5ca02c:0x39862c);
            vertex(x,y+size-.008,z,0,1,0,.7);
            vertex(x+dx-dz*.41,y+size+.009,z+dz+dx*.41,0,1,0,.96);
            vertex(x+dx+dz*.41,y+size+.013,z+dz-dx*.41,0,1,0,1.18);
            idx.push(n,n+2,n+1,n,n+1,n+2);
          }
        }
      }
      const front=f.b+d*(row?-.001:.49);
      kit.box(front,.762+row*.19,a,.026,.148,.434,0x1b201d);
      kit.panel(produce[type],front+d*.016,.764+row*.19,a,.407,.116,d*Math.PI/2);
    }
    // A second price rail on the end seen from the entrance.
    kit.box(f.b,.69,f.a-1.205,.83,.18,.018,0x1e211e);
    kit.panel(produce[k%4],f.b,.69,f.a-1.22,.55,.145);
  }
  const bk=layout.fixtures.find(f=>f.t==='bakery');
  if(bk) {
    const d=bk.b<W/2?1:-1;
    const side=offset=>bk.b+offset*d;
    kit.box(side(.255),1.08,bk.a,.012,2.07,bk.len,0x453123,1);
    for(let i=0;i<Math.round(bk.len/1.3);i++) {
      const a=bk.a-bk.len/2+.65+1.3*i;
      kit.box(side(.354),1.08,a-.626,.24,2.07,.043,0xba8a50,1);
      for(let j=0;j<4;j++) {
        const y=.22+j*.48;
        kit.box(side(.369),y,a,.22,.078,1.28,0xc99c60,1);
        kit.box(side(.456),y+.39,a,.021,.017,1.18,0xffe6c6,4);
        kit.box(side(.369),y+.417,a,.22,.042,1.28,0x624937,1);
        kit.box(side(.478),y+.046,a,.02,.061,1.23,0xb97838,1);
        const type=(i%2+j)%4,count=type===0?4:type===1?5:7;
        for(let k=0;k<count;k++) {
          const t=layout.seed(47*i+17*j+k), tone=.86+.36*t;
          const x=side(.374),z=a+(k-(count-1)/2)*1.17/count+t*.012;
          if(type===0) {
            item(x,y+.126,z,.099,.093,.145,0xd78a3f,tone,t*.23);
            for(let u=-1;u<=1;u++)item(side(.43),y+.195,z+u*.059,.042,.013,.012,0xfbc58a,tone,.46);
          } else if(type===1) {
            for(let n=0;n<3;n++)item(side(.337+.069*(n%2)),y+.084+.059*Math.floor(n/2),
              z,.034,.036,.116,0xf1b652,tone,.1*t,d*.047);
          } else if(type===2) {
            item(x,y+.087,z,.081,.051,.08,0xb86a23,tone,t);
            item(x,y+.132,z,.055,.014,.055,0xffdf9a,tone,t);
            item(x,y+.143,z,.021,.009,.021,0x672c2e,tone,t);
          } else {
            item(x,y+.106,z,.077,.064,.076,0xe29843,tone,t);
            item(x,y+.155,z,.058,.018,.052,0xfbead2,tone,t);
          }
        }
        kit.panel(['chleb','rohlik','kolac','kobliha'][type],side(.493),y+.006,a,.365,.095,d*Math.PI/2);
      }
    }
  }
  fruit.dispose();

  const half=Math.min(5,Math.floor(Math.min(c,W-c)/.6));
  const first=layout.aAisle0-1.2, end=Math.min(D-1.2,stands.at(-1)?.a+2.35||first);
  for(let i=-half;i<half;i++)for(let j=0;first+(j+1)*.6<=end;j++) {
    const x=c+i*.6+.3,a=first+j*.6+.3;
    let n=pos.length/3;
    colour.setHex(0xe4ddcd);
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]])vertex(x+u*.297,.009,a+v*.297,0,1,0,1);
    idx.push(n,n+1,n+2,n,n+2,n+3);
    colour.setHex(0x9e998c);
    for(const d of [-1,1]) {
      n=pos.length/3;
      for(let k=0;k<=5;k++) {
        const t=k*Math.PI/10;
        vertex(x+d*.297*(1-Math.cos(t)),.012,a+d*.297*Math.sin(t),0,1,0,1);
        vertex(x+d*.297*Math.sin(t),.012,a+d*.297*(1-Math.cos(t)),0,1,0,1);
      }
      for(let k=n;k<n+10;k+=2)idx.push(k,k+1,k+3,k,k+3,k+2);
    }
  }
  const geo=new T.BufferGeometry();
  for(const [key,data] of [['position',pos],['normal',norm],['color',col]])
    geo.setAttribute(key,new T.Float32BufferAttribute(data,3));
  geo.setIndex(idx);
  geo.setAttribute('finish',new T.BufferAttribute(new Float32Array(pos.length/3),1));
  const mat=furniture(lighting.uniforms),mesh=new T.Mesh(geo,mat);
  mesh.name='Albert / Tržnice';mesh.matrixAutoUpdate=false;
  group.add(mesh);
  return ()=>{mesh.removeFromParent();geo.dispose();mat.dispose();};
}
