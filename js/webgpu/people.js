// The first two matrices are the wardrobe cut and dyes. Ultra sets style.w
// and adds the motion, body dimensions, haircut and blink in a third one.
// The pivot and pelvis are sampled *after* solving the visible skeleton.
export const peopleShader = /* wgsl */ `
fn turnAround(pivot:vec3f, angles:vec3f) -> mat4x4f {
  let c=cos(angles);
  let s=sin(angles);
  let r=mat3x3f(c.x,0.,-s.x, 0.,1.,0., s.x,0.,c.x)
       *mat3x3f(1.,0.,0., 0.,c.y,s.y, 0.,-s.y,c.y)
       *mat3x3f(c.z,s.z,0., -s.z,c.z,0., 0.,0.,1.);
  return mat4x4f(vec4f(r[0],0.),vec4f(r[1],0.),vec4f(r[2],0.),vec4f(pivot-r*pivot,1.));
}
fn dressedPose(p:vec4f, item:Item, skin:mat4x4f) -> mat4x4f {
  let slot=u32(-item.glow.w);
  let data=bones[slot];
  if (data[1].w==0.) { return skin; }
  let detail=bones[slot+2u];
  let motion=detail[0];
  if (all(motion==vec4f(0.))) { return skin; }
  let fit=detail[1];
  let tail=detail[2].x>.5 && p.w>.5 && p.z>.12;
  let head=select(smoothstep(fit.y-.025,fit.y+.059,p.y)*(1.-smoothstep(.085,.15,abs(p.x))),1.,p.w>1.5 || tail);
  let torso=smoothstep(fit.x,fit.x+.28,p.y);
  let look=turnAround(data[2].xyz,vec3f(motion.xy*head,0.));
  let bend=turnAround(data[3].xyz,vec3f(0.,motion.zw*torso));
  return bend*look*skin;
}
fn facePoint(v:Vertex, slot:u32) -> vec3f {
  let p=v.position;
  let detail=bones[slot+2u];
  let face=detail[3];
  // The solid m01 cut already has individually posed locks. Collapse
  // only its separate alpha cards, also in the shadow and mirror passes.
  if (p.w>1.5 && detail[2].z>.5) { return vec3f(0.); }
  if (face.z<=0. || face.x<=0. || p.w>1.5 || v.uv.y>=.37) { return p.xyz; }
  let offset=p.y-face.x;
  let lids=(1.-smoothstep(.012,.022,abs(abs(p.x)-.032)))*(1.-smoothstep(.006,.016,abs(offset)));
  let close=face.z*lids*(1.-smoothstep(.005,.046,p.z-face.y));
  return p.xyz-vec3f(0.,(offset+.002)*.97,.003)*close;
}

// Use bind metres so the folds stay attached as the elbows and waist bend.
// Fade the yarn before it can alias at a distant camera or across a cut.
fn clothFinish(p:vec4f, item:Item, rgb:vec3f, pixel:f32) -> vec4f {
  if (p.w>.5) { return vec4f(rgb,select(.75,.87,p.w>1.5)); }
  let data=bones[u32(-item.glow.w)];
  let cut=data[0];
  let h=(p.y-cut.x)/max(.01,cut.y-cut.x);
  let x=abs(p.x);
  let panel=1.-smoothstep(cut.z*.68,cut.z*1.12,x);
  let waist=panel*smoothstep(.02,.13,h)*(1.-smoothstep(.63,.96,h));
  let trouser=panel*smoothstep(.32,.68,p.y/cut.x)*(1.-smoothstep(-.1,.04,h));
  let cloth=max(waist,trouser);
  let detail=1.-smoothstep(.006,.022,pixel);
  let arc=1.5*sin(19.*p.x+.38)+p.z*8.;
  let phase=76.*(p.y-cut.x)+arc;
  let crease=sin(phase)+.37*sin(phase*1.87+1.4);
  let pleat=sin(x*72.+5.*p.y+1.6*cos(29.*p.y));
  let weave=sin(693.*(p.y+p.z))*sin(575.*(p.x-p.z));
  let cotton=1.+detail*(.092*crease*waist+.066*pleat*trouser)
    +.051*weave*cloth*(1.-smoothstep(.001,.005,pixel));
  let contact=1.-.24*trouser*(1.-smoothstep(.01,.088,x));
  return vec4f(rgb*cotton*contact,mix(.89,.965,cloth));
}
// Indirect light facing out from the two lit café frontages. Fade at the
// corners and above the ground floor. The direct street lamps stay local.
fn arcadeBounce(pos:vec3f,n:vec3f) -> vec3f {
  let q=(frame.eye.xyz-vec3f(-95620.,192.6,-6180.))+pos;
  if (abs(q.x)>45. || abs(q.z)>52. || abs(q.y)>5.) { return vec3f(0.); }
  let east=vec2f(.95,-.31);
  let south=vec2f(.39,.92);
  let a=dot(q.xz,east);
  let b=dot(q.xz,south);
  let patio=smoothstep(-10.,2.,a)*(1.-smoothstep(34.,42.,a))
    *smoothstep(-5.,14.,b)*(1.-smoothstep(15.,18.,b));
  let arcade=smoothstep(-40.,-28.,b)*(1.-smoothstep(2.,11.,b))
    *smoothstep(11.,33.,a)*(1.-smoothstep(34.,39.,a));
  let light=arcade*(.38+.62*max(0.,dot(n.xz,east)))+patio*(.38+.62*max(0.,dot(n.xz,south)));
  return vec3f(.42,.22,.11)*light*(1.-smoothstep(2.,5.,abs(q.y)));
}

fn peopleBounce(sky:vec3f, n:vec3f, eye:vec3f, d:f32) -> vec3f {
  let close=1.-smoothstep(5.,12.,d);
  let edge=pow(1.-clamp(dot(n,eye),0.,1.),3.);
  let lower=1.-smoothstep(-.7,.7,n.y);
  // Keep the fill tied to the scene's actual sky and reflected ground.
  let wrap=frame.ambient.rgb*(.10+(.85-.52*close)*edge)
    +frame.bounce.rgb*close*(.15+.7*lower);
  return sky+wrap;
}
`;
