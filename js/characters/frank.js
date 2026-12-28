// Player-only portrait on Owen's compatible HG rig. The offsets are part of
// the preset, so zeroing the editor always restores this face.
import { BufferAttribute, CanvasTexture, SRGBColorSpace } from 'three';

const mix = (a,b,t) => a+(b-a)*t;
function smooth(a,b,x) {
  const u=Math.min(1,Math.max(0,(x-a)/(b-a)));
  return u*u*(3-2*u);
}
const bell = x => Math.exp(-x*x);

// HGF1 weights, measured in the same steps as the editable face fields.
const rest = [
  -.3, .4, -.6,  .1, 1.4, -1.2, 1.7,   0, -.5, -.8, -1.2, 0,
  .6, -1.6, -.4, -1.45, .1, 1, 1.5,   .6, .5, .6, .7,
  -1.3, -.5, -1.9,  -.5, .2,  -.1, .2, .4, .4, -1.9,
  .9, -2, -.5, 1.9, -.8, 1.3, .5, -1.9, .3, -.1, .5,
  -.8, -1.1, -1.6, -2.9, -.4, -.4,
];
export function frankWeights(values) {
  return rest.map((v,i)=>v+values[i]*(1-Math.abs(v)*.12));
}

// Bind-space millimetres. Use smooth volumes across seams and hair roots.
// Neither the game skeleton nor any other instance receives these changes.
export function sculptFrank(base, result) {
  const {position,feature,uv,color} = base.attributes;
  const dst=result.attributes.position.array;
  const tint=result.attributes.color;
  for (let i=0;i<position.count;i++) {
    const tag=feature.getX(i);
    if (tag!==1 && tag!==2) continue;
    const x=position.getX(i)*1000, y=position.getY(i)*1000-1850, z=position.getZ(i)*1000;
    if (y < -290) continue;
    const j=i*3, ax=Math.abs(x), hair=tag===2;
    const face=smooth(-15,-80,z);
    const jaw=smooth(-133,-183,y)*smooth(-258,-217,y)*(1-face*bell(x/36)*smooth(-205,-175,y));
    const brow=bell((y+85)/12)*bell((ax-35)/23)*face;
    const nose=bell((y+138)/18)*bell(x/16)*smooth(-105,-128,z);
    const lips=bell((y+173)/14)*bell(x/25)*face;
    const eye=uv.getX(i)>.375 && uv.getX(i)<.5 && uv.getY(i)<.25 && !hair;
    if (eye) {
      // Bring the resting gaze slightly down toward the viewer.
      dst[j]   -= .000063*(z+91);
      dst[j+1] += .000089*(z+91);
      dst[j+2] += .000063*(x-Math.sign(x)*33)-.000089*(y+100);
    } else {
      dst[j+1]-=(.0015*bell((y+105)/5)+.00085*bell((y+97)/3))*bell((ax-33)/12)*face;
    }
    const cheek=bell((y+145)/28)*smooth(25,66,ax);
    dst[j]   -= .001*x*(.018*jaw+.062*cheek+.03*lips-.056*bell((y+209)/19)*face);
    dst[j+1] += .001*(7.1*brow+4.5*nose-jaw*(4.8+.6*face)-.11*(y+173)*lips);
    if (!hair && lips>.12) {
      const crease=uv.getY(i)*1024-525.7-.006*x*x;
      dst[j+1]+=.001*lips*((4.15*(1-2*smooth(-2,2,crease))+.8)*bell(x/21)+1.55*bell(x/5));
    }
    dst[j+2] += .001*(3*brow+1.6*jaw*face-2.2*cheek*face);
    const side=smooth(47,83,ax)*smooth(-98,-45,y);
    const top=smooth(-39,24,y);
    const front=smooth(-38,-94,z);
    const cap=smooth(-70,-26,y);
    // Clip the sides close to the temples and comb the crest up and back.
    dst[j] -= .001*(x*(.053*side+.081*top)+6*top*front+Math.sign(x)*Math.max(0,ax-73)*.51*side);
    dst[j+1] += .001*(top*4+cap*front*(10-6*side)-5*side);
    dst[j+2] += .001*cap*front*(4+14*top);
    if (!hair) continue;
    const strand=uv.getX(i)<.5;
    if (strand && y < -145 && z < -88) dst[j+2]+=.014*smooth(-83,-115,z)*smooth(-217,-166,y);
    if (strand && y > -60 && z < -80) {
      dst[j+1]+=.008*front*bell((y+33)/13);
      dst[j+2]+=.004*front*bell((y+33)/12);
    }
    if (strand && y > -96 && y < -67) dst[j+2]+=.0015*brow;
    const grey=color.getX(i);
    const shade=y < -130 ? .93 : (y < -78 && z < -90 ? .81 : .23);
    tint.setXYZ(i,grey*shade*.85,grey*shade,grey*shade*1.03);
  }
  tint.needsUpdate=true;
}

// A narrow upper dental arch behind the parted lips. Keep all original
// indices and the entire expression palette. Only these extra points
// follow the skull itself. The arch is hidden on the coarse meshes.
export function incisors(base,g,values) {
  const first=base.attributes.position.count;
  const teeth=6, rows=4, cols=7;
  const count=teeth*rows*cols;
  if (g.attributes.position.count===first) {
    for (const [k,v] of Object.entries(g.attributes)) {
      const a=new v.array.constructor((first+count)*v.itemSize);
      a.set(v.array);
      g.setAttribute(k,new BufferAttribute(a,v.itemSize,v.normalized));
    }
    const index=new Uint32Array(base.index.count+teeth*(rows-1)*(cols-1)*6);
    index.set(base.index.array);
    let at=base.index.count;
    for(let i=0;i<teeth;i++) for(let y=0;y<rows-1;y++) for(let x=0;x<cols-1;x++) {
      const k=first+(i*rows+y)*cols+x;
      index.set([k,k+cols,k+1,k+1,k+cols,k+cols+1],at);
      at+=6;
    }
    g.setIndex(new BufferAttribute(index,1));
  }
  const {position,normal,color,feature,skinWeight,skinIndex,uv}=g.attributes;
  const dz=-values[26]*.00135-values[30]*.00058;
  const dy=-values[27]*.0011;
  for(let i=0;i<teeth;i++) {
    const side=i<3 ? -1 : 1, tooth=i<3 ? 2-i : i-3;
    const radius=[4.1,3.3,2.7][tooth], mid=[4.15,11.55,17.55][tooth];
    for(let y=0;y<rows;y++) for(let x=0;x<cols;x++) {
      const k=first+(i*rows+y)*cols+x;
      const u=x/3-1, a=mid*side+radius*u;
      const edge=Math.abs(u)**4;
      const top=[0,.8,4,7][y];
      position.setXYZ(k,a*.001,1.85+dy+.001*(-173.2+top+.65*tooth+edge*.62),
        dz+.001*(-117.8+.022*a*a+.48*edge+.08*(y-1)**2));
      const nx=.043*a+u*.36, ny=y===0 ? -.38 : -.04, n=Math.hypot(nx,ny,1);
      normal.setXYZ(k,nx/n,ny/n,-1/n);
      const enamel=.55-.09*tooth-.14*edge-.05*y;
      color.setXYZ(k,enamel,enamel*.93,enamel*.78);
      uv.setXY(k,.2,.875);
      feature.setX(k,1);
      skinIndex.setXYZW(k,5,0,0,0);
      skinWeight.setXYZW(k,1,0,0,0);
    }
  }
}

// Pigment in the game model's UV space. The head, hair and eyes keep
// their original material response at every camera angle.
function pigment(image) {
  const atlas=document.createElement('canvas');
  atlas.width=2048;
  atlas.height=1024;
  const ctx=atlas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0);
  const layer=ctx.getImageData(0,0,atlas.width,atlas.height), rgb=layer.data;
  let state=21893;
  const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  for (let y=0;y<1024;y++) for (let x=0;x<2048;x++) {
    const k=(y*2048+x)*4;
    if (x>=768 && x<1024 && y<256) {
      const r=Math.hypot(x-895,y-127);
      if (r>31 || r<9) continue;
      const edge=smooth(9,12,r)*smooth(31,27,r);
      const value=rgb[k]*.77+rgb[k+1]*.23;
      rgb[k]=mix(rgb[k],value*.86,edge);
      rgb[k+1]=mix(rgb[k+1],value,edge);
      rgb[k+2]=mix(rgb[k+2],value*1.11,edge);
      continue;
    }
    if (x<1024 && !(x<768 && y<768)) continue;
    const a=Math.abs(x-1536);
    const blush=a<200 && x>1024 ? bell((y-427)/62)*bell((a-139)/52) : 0;
    const eye=a<200 && x>1024 ? bell((y-362)/37)*bell((a-97)/48) : 0;
    const fold=eye>.12 ? y-334-.006*(a-90)**2 : 0;
    const lid=eye>.12 ? (18*bell((fold-7)/4)-28*bell(fold/2))*bell((a-90)/30) : 0;
    const lips=x>1024 && a<100 ? smooth(85,57,a)*bell((y-524)/21) : 0;
    rgb[k]=rgb[k]*1.056+blush*7+eye*21+lid;
    rgb[k+1]=rgb[k+1]*1.089-lips*8+eye*15+lid;
    rgb[k+2]=rgb[k+2]*1.109+blush*5+lips*4+eye*14+lid;
  }
  ctx.putImageData(layer,0,0);
  ctx.translate(1536,0);
  // Fine, tapered hairs in the unwrapped chin, upper lip and brows. A
  // stable seed keeps the same growth pattern on every device and LOD.
  function stroke(x,y,dx,dy,w,alpha) {
    ctx.globalAlpha=alpha;
    ctx.strokeStyle='#35251d';
    ctx.lineWidth=w;
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.quadraticCurveTo(x+dx*.6,y+dy*.35,x+dx,y+dy);
    ctx.stroke();
  }
  for (let i=0;i<17600;i++) {
    const x=(rand()-.5)*542, a=Math.abs(x);
    const jaw=631-69*(a/225)**1.85;
    const y=jaw+(rand()-.45)*91;
    const density=bell((y-jaw+2)/24)*smooth(282,195,a);
    stroke(x,y,x*.008+rand()*2-1,1+rand()*3,.45+rand()*.8,density*(.2+rand()*.57));
  }
  for (let i=0;i<315;i++) stroke((rand()-.5)*43,557+rand()*22,rand()*4-2,2+rand()*4,.8,rand()*.22);
  for (const sign of [-1,1]) {
    for (let i=0;i<540;i++) {
      const x=rand()*81, arch=481+38*(x/81)**2;
      stroke(x*sign,arch+(rand()-.5)*19,(2+rand()*6)*sign,3+rand()*5,
        .42+rand()*.66,(.06+rand()*.23)*smooth(86,65,x));
    }
    for (let i=0;i<290;i++) {
      const x=40+rand()*107, arch=316+14*((x-83)/54)**2;
      const s=(x-37)/107;
      stroke(x*sign,arch+(rand()-.5)*(15-6*s),(3+rand()*8)*sign,14*s-8,
        .5+rand()*.7,(.11+rand()*.26)*smooth(1,.8,s));
    }
  }
  ctx.globalAlpha=.5;
  ctx.fillStyle='#77422e';
  for(const [x,y,r] of [[-71,229,2.7],[-86,479,2.1]]) {
    ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill();
  }
  const texture=new CanvasTexture(atlas);
  texture.flipY=false;
  texture.colorSpace=SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

let surface, users=0, drop;
async function makeSurface(av) {
  await av.hiWait;
  if (av.hi?.image) return pigment(av.hi.image);
  const r=await fetch('/assets/people/'+av.meta.atlas,{signal:AbortSignal.timeout?.(12000)});
  if (!r.ok) return null;
  const image=await createImageBitmap(await r.blob());
  try { return pigment(image); } finally { image.close(); }
}

export function frankMaterial(person,redraw) {
  const mesh=person.parts.cluster, before=mesh.material;
  const material=before.clone();
  material.userData={...before.userData,frank:true};
  let closed=false;
  clearTimeout(drop);
  users++;
  surface ??= makeSurface(person.avatar).catch(()=>null);
  const ready=surface.then(texture=>{
    if (closed || !texture) return;
    material.map=texture;
    mesh.material=material;
    redraw?.();
  });
  return {ready,release(){
    closed=true;
    mesh.material=before;
    material.dispose();
    if (--users===0) drop=setTimeout(()=>{
      surface?.then(t=>t?.dispose());
      surface=null;
    },5000);
  }};
}
