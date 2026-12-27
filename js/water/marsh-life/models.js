import * as T from 'three';

// Local +X points towards the nose. One unit is one body length. Rings
// include a vertical offset for the lower jaw and the arched abdomen.
class Form {
  positions=[];
  colors=[];
  indices=[];
  wings=Infinity;

  vertex(x,y,z,c) {
    this.colors.push(c[0],c[1],c[2],c[3]??1);
    return this.positions.push(x,y,z)/3-1;
  }
  body(profile,sides,pigment,z=0) {
    for (const [j,[x,h,w,y=0]] of profile.entries()) {
      for (let i=0;i<sides;i++) {
        const t=Math.PI*2*i/sides;
        const k=this.vertex(x,y+h*Math.cos(t),z+w*Math.sin(t),pigment(Math.cos(t),j));
        if (!j) continue;
        const next=k+(i===sides-1?1-sides:1);
        this.indices.push(k-sides,next-sides,k, k,next-sides,next);
      }
    }
  }
  eye(x,y,z,r,iris) {
    const profile=[-1,-.68,0,.68,1].map(u=>{
      const h=r*Math.sqrt(1-u*u);
      return [x+r*u,h,h*.73,y];
    });
    for (const s of [-1,1]) {
      this.body(profile,7,()=>iris,z*s);
      if (iris===black) continue;
      this.body(profile.map(([u,h,w])=>[x+(u-x)*.64,h*.64,w*.57,y+.002]),6,()=>black,(z+.5*r)*s);
    }
  }
  membrane(color,...corners) {
    for (const points of [corners,corners.slice().reverse()]) {
      const start=this.positions.length/3;
      for (const [i,p] of points.entries()) {
        const k=this.vertex(...p,color);
        if (i>=2) this.indices.push(start,k-1,k);
      }
    }
  }
  limb(color,r,...points) {
    const a=new T.Vector3(),b=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3();
    for (let j=1;j<points.length;j++) {
      a.fromArray(points[j-1]);
      b.fromArray(points[j]);
      const dir=b.clone().sub(a).normalize();
      u.set(0,1,0).cross(dir).normalize();
      v.crossVectors(dir,u);
      const start=this.positions.length/3;
      for (const end of [a,b]) for (let i=0;i<3;i++) {
        const angle=i*2*Math.PI/3;
        const p=end.clone().addScaledVector(u,r*Math.cos(angle)).addScaledVector(v,r*Math.sin(angle));
        this.vertex(p.x,p.y,p.z,color);
      }
      for (let i=0;i<3;i++) {
        const l=start+i,h=start+(i+1)%3;
        this.indices.push(l,h,l+3,h,h+3,l+3);
      }
    }
  }
}

const black=[.005,.006,.003];
function roach(m) {
  const fins=[.244,.098,.039,.66],tail=[.156,.098,.039,.84];
  m.body([
    [-.345,.002,.001],[-.317,.034,.021],[-.238,.048,.032],[-.157,.081,.05],
    [-.04,.121,.071,.011],[.09,.139,.081,.009],[.21,.13,.076],
    [.283,.111,.066],[.321,.105,.061],[.4,.08,.05],[.478,.031,.023,.005],[.5,.002,.002,.009],
  ],14,(up,j)=>{
    const c=up>.82?[.047,.064,.035]:up>.53?[.082,.114,.068]:
      up>.12?[.27,.286,.147]:up>-.49?[.51,.49,.331]:[.63,.65,.47];
    return c.map(k=>k*(j===7?.64:j===8?1.13:1));
  });
  m.eye(.397,.031,.042,.019,[.32,.19,.048]);
  for (const s of [-1,1]) {
    m.membrane(tail,[-.294,0,0],[-.32,.036*s,0],[-.50,.136*s,0],[-.459,.039*s,0],[-.404,0,0]);
    m.membrane(fins,[.26,-.016,.063*s],[.19,-.061,.12*s],[.151,-.071,.132*s],
      [.111,-.059,.129*s],[.143,-.04,.099*s],[.186,-.017,.071*s]);
    m.membrane(fins,[.065,-.11,.041*s],[-.058,-.153,.076*s],[.016,-.074,.042*s]);
  }
  m.membrane(tail,[.128,.133,0],[.008,.209,0],[-.035,.187,0],[-.154,.072,0]);
  m.membrane(fins,[-.124,-.06,0],[-.24,-.115,0],[-.215,-.04,0]);
}

function tadpole(m) {
  m.body([
    [-.51,.001,.001],[-.46,.008,.003],[-.41,.013,.005],[-.36,.017,.007],
    [-.29,.02,.01],[-.22,.024,.013],[-.15,.03,.018],[-.07,.037,.023],
    [.056,.048,.033],[.13,.089,.084],[.234,.137,.129],[.338,.146,.143],
    [.415,.124,.121],[.48,.064,.071],[.49,.001,.001],
  ],10,(u,j)=>j<9?[.038,.036,.012]:u>.45?[.015,.018,.009]:[.026,.022,.008]);
  m.eye(.386,.092,.081,.038,black);
  for (const s of [-1,1]) {
    const veil=[.173,.15,.062,.39];
    const edge=[[-.51,0],[-.46,.023],[-.41,.041],[-.36,.055],[-.29,.067],
      [-.22,.078],[-.15,.09],[-.07,.096],[.056,.08],[.16,.064]];
    for (let i=1;i<edge.length;i++) {
      const [x,h]=edge[i-1],[u,v]=edge[i];
      m.membrane(veil,[x,0,0],[x,h*s,0],[u,v*s,0],[u,0,0]);
    }
  }
}

function mosquito(m) {
  const umber=[.058,.032,.012],stripe=[.285,.21,.122];
  m.body([
    [-.64,.001,.001,.098],[-.54,.034,.037,.088],[-.46,.04,.038,.071],
    [-.43,.04,.04,.066],[-.33,.038,.038,.045],[-.3,.04,.038,.039],
    [-.17,.027,.028,.02],[-.107,.023,.021,.011],[-.05,.078,.073,.02],
    [.026,.09,.078,.025],[.093,.055,.049],[.12,.03,.029],[.167,.061,.055],[.213,.001,.001],
  ],7,(u,j)=>j===3||j===5?stripe:umber);
  m.eye(.166,.014,.037,.041,black);
  m.limb(black,.009,[.185,0,0],[.496,-.15,0]);
  for (const s of [-1,1]) {
    m.limb(umber,.006,[.178,.026,.03*s],[.33,.11,.136*s]);
    for (let i=-1;i<=1;i++) {
      const x=.32*i;
      m.limb(umber,.009,[i*.035,-.03,.026*s],[x*.75,.073,.26*s],[x,-.21,.44*s],
        [x*1.52-.112,-.37,.52*s]);
    }
  }
  m.wings=m.positions.length/3;
  for (const s of [-1,1]) {
    m.membrane([.52,.48,.36,.33],[-.022,.052,.045*s],[-.174,.112,.44*s],
      [-.343,.149,.57*s],[-.406,.113,.487*s],[-.235,.064,.216*s]);
  }
}

export function model(kind) {
  const m=new Form();
  // Soft shadow under the centre of mass, drawn before the body in the
  // same transparent batch. The light path and depth are resolved live.
  if (kind!=='mosquito') {
    const fish=kind==='fish',x=fish?.075:.276;
    m.vertex(x,0,0,[.007,.012,.005,.54]);
    for (let i=0;i<12;i++) {
      const a=i*Math.PI/6;
      m.vertex(x+(fish?.53:.36)*Math.cos(a),0,(fish?.19:.25)*Math.sin(a),[.007,.012,.005,0]);
      m.indices.push(0,(i+1)%12+1,i+1);
    }
  }
  const shadow=m.positions.length;
  ({fish:roach,tadpole,mosquito})[kind](m);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(m.positions,3));
  g.setIndex(m.indices);
  g.computeVertexNormals();
  return {shadow,xyz:g.attributes.position.array,normals:g.attributes.normal.array,
    colors:new Float32Array(m.colors),indices:g.index.array,wings:m.wings};
}
