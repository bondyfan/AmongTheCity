import { rememberShape } from './hg-figure.js';

function smooth(a,b,t) {
  const x=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return x*x*(3-2*x);
}

function bell(x){return Math.exp(-x*x);}

// Measure once on the permanent mesh. The eyes have a separate atlas
// island. Use the same origin when the streamed head or motion rig arrives.
function anchor(face,p,uv,feature) {
  let n=0, x=0, y=0, z=0;
  for (let i=0;i<p.count;i++) {
    if (feature.getX(i)!==1 || p.getY(i)<face.head || uv.getX(i)<=.375 ||
        uv.getX(i)>=.5 || uv.getY(i)>=.25) continue;
    n++;
    x+=Math.abs(p.getX(i));
    y+=p.getY(i);
    z+=p.getZ(i);
  }
  if (!n) return;
  face.eyeY=y/n;
  face.width=Math.max(.94,Math.min(1.09,x/n/.032));
  face.depth=z/n+.087;
}

// Kamila E's short chin lift and shallower taper at the sides. The field
// ends below the lips and blends to zero before the neck and ear seams.
function jaw(d,face,x,y,z) {
  const u=x/face.width, a=Math.abs(u), front=face.depth-z;
  const edge=smooth(.017,.048,a), side=smooth(.028,.052,a);
  const zone=face.softness*smooth(-.135,-.118,y)*(1-smooth(-.118+.015*side,-.086+.035*side,y))
    *smooth(.014,.059,front)*(1-smooth(.062,.075,a));
  const axis=.38+.545*(1-smooth(.014,.047,a));
  const lift=.0029+.0026*bell((a-.036)/.017)+.0028*bell((front-.070)/.020);
  d[0]=-zone*.38*x*(.073+.108*(1-smooth(.022,.067,a)))*(.54+.46*smooth(.028,.071,front));
  d[1]=zone*axis*lift;
  d[2]=zone*axis*(.0033*smooth(.078,.106,front)*(1-.41*edge)+.0023*bell((front-.049)/.019));
}

export function applyPortrait(g,face) {
  const {position:p,normal:n,uv,feature}=g.attributes;
  if (!face.eyeY) anchor(face,p,uv,feature);
  if (!face.eyeY) return;
  const d=[0,0,0], q=[0,0,0], e=.0001;
  const grad=new Float64Array(9);
  rememberShape(p,()=>{
    for (let i=0;i<p.count;i++) {
      if (feature.getX(i)!==1 || uv.getX(i)<=.5) continue;
      const x=p.getX(i), y=p.getY(i)-face.eyeY, z=p.getZ(i);
      if (y<-.136 || y>-.05 || Math.abs(x)>.083) continue;
      jaw(d,face,x,y,z);
      if (d[1]===0) continue;
      p.setXYZ(i,x+d[0],p.getY(i)+d[1],z+d[2]);
      // Solve (I + grad displacement)^T n' = n by fixed-point iteration.
      // Keep the original author normals even at split UV vertices.
      const ax=n.getX(i),ay=n.getY(i),az=n.getZ(i);
      for(let j=0;j<3;j++){
        jaw(q,face,x+(j===0?e:0),y+(j===1?e:0),z+(j===2?e:0));
        for(let k=0;k<3;k++)grad[j*3+k]=(q[k]-d[k])/e;
      }
      let a=ax,b=ay,c=az;
      for(let j=0;j<5;j++){
        const u=ax-grad[0]*a-grad[1]*b-grad[2]*c;
        const v=ay-grad[3]*a-grad[4]*b-grad[5]*c;
        c=az-grad[6]*a-grad[7]*b-grad[8]*c;
        a=u;b=v;
      }
      const len=Math.sqrt(a*a+b*b+c*c)||1;
      n.setXYZ(i,a/len,b/len,c/len);
    }
  });
}
