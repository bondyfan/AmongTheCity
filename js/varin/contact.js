// Secondary motion in the posed mesh, in cm. Rest space keeps the mask on
// the same vertices as the hips move. All timing is relative to contact.
export function makeLunaImpact(rest) {
  const smooth = v => (v = Math.max(0, Math.min(1, v)), v*v*(3-2*v));
  const bins = 48, travel = .096;
  const wave = new Float32Array(bins + 1);
  const weights = [];

  for (let i = 0; i < rest.length; i++) {
    const {x, y, z, b} = rest[i], side = Math.sign(z), w = Math.abs(z);
    if (b > 0 || w <= 2 || x <= -4 || y <= 44.5 || y >= 64) continue;

    // Leave the central seam, thigh crease and lumbar transition fixed.
    // The resting left palm and wrist move with the hips. Reserve the entire
    // contact patch, including the thumb, plus clearance for the wave.
    const hand = z > 0 ? 1 - smooth((y-50)/5) * smooth((8-x)/4) : 1;
    const seam = 2 + 4*smooth((y-50)/6);
    const mask = hand * smooth((w-seam)/4.5) * smooth((x+4)/9)
               * smooth((y-44.5)/4.8) * smooth((64-y)/6);
    if (!mask) continue;

    const up = y-50.5, out = w-8.6;
    const radius = Math.hypot(up, out, .75*(11-x));
    // Compression displaces tissue in the two transverse directions.
    // Keep the attachment at the inner edge of the pad stationary.
    const free = mask * smooth(Math.hypot((y-49)/6.7, (w-5)/5.5));
    const pad = free * Math.exp(-radius*radius/55);
    const rim = free * Math.exp(-radius*radius/153);
    // Roll the wave over the curved surface. Counter-motion at the rim
    // limits net volume change as the crest travels away from the pad.
    const roll = .72 - 3.55*smooth((radius-2)/9);
    const delay = Math.min(bins, radius*bins/16);
    const index = Math.min(bins-1, Math.floor(delay));
    weights.push(3*i, index, delay-index,
      -.70*pad, .081*up*rim, side*.081*out*rim,
      roll*rim, (1.68+.06*up)*rim, side*(.56+.112*out)*rim);
  }
  const data = new Float32Array(weights);

  // Undo the accent in rhythmPhase so the spring keeps its period even
  // on the fast approach. Wrap only in the silent part of each cycle.
  function elapsed(phase, accent, beats) {
    const turn = 2*Math.PI;
    const angle = phase + 2*Math.atan2(-accent*(1-Math.cos(phase)), 1+accent*Math.sin(phase));
    const delta = angle - (Math.PI - 2*Math.atan(2*accent));
    return (delta - turn*Math.floor(delta/turn+.15)) * (5.3/(turn*beats));
  }

  function spring(t) {
    if (t <= -.052 || t >= .33) return 0;
    if (t < 0) return smooth(1+t/.052);
    return (1+14*t)*Math.exp(-14*t)*Math.cos(27*t)*smooth((.33-t)/.09);
  }

  return function applyImpact(positions, vars) {
    const {impact, phase, p, mode, hard, drive, gap} = vars;
    if (!(impact > 0) || gap > 0) return;
    const slow = mode === 0;
    const soft = (slow ? .21 : .48)*(1-hard);
    const strength = impact*(.92+.16*drive)*(.94+.06*Math.cos(.5*phase+.3));
    const pressure = strength*(soft+hard)*smooth((p-.86)/.14);
    const softTime = elapsed(phase, slow ? 0 : .045, slow ? 2 : 4);
    const hardTime = elapsed(phase, .29, 10);

    // Rebuild a short delay line from phase alone. Pause, reverse seeks
    // and loop boundaries need no integration or previous-frame state.
    let active = pressure > 0;
    for (let j = 0; j <= bins; j++) {
      const lag = .016 + travel*j/bins;
      wave[j] = strength*(soft*spring(softTime-lag) + hard*spring(hardTime-lag));
      if (wave[j]) active = true;
    }
    if (!active) return;

    for (let k = 0; k < data.length; k += 9) {
      const i = data[k], j = data[k+1];
      const response = wave[j] + data[k+2]*(wave[j+1]-wave[j]);
      positions[i]   += pressure*data[k+3] + response*data[k+6];
      positions[i+1] += pressure*data[k+4] + response*data[k+7];
      positions[i+2] += pressure*data[k+5] + response*data[k+8];
    }
  };
}

export function makeLunaContact(bodySkins,isIris) {
  const smooth = t => t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t);
  const W=30,H=20, heads=new Int32Array(W*H);
  // Allow for the different diagonals of the triangulations between
  // samples. The lower turns are more curved than the central patch.
  const clearance=y=>.045+.035*smooth((51-y)/4)+.013*smooth((y-52)/3);

  function patch(mesh,f) {
    const g=mesh.geometry, {position,restPos,anchors}=g.attributes;
    const a=position.array,r=restPos.array,h=anchors.array,idx=g.index.array;
    const active=new Uint8Array(position.count), data=[];
    for(let i=0;i<r.length;i+=3) {
      const x=r[i],y=r[i+1],z=r[i+2],w=Math.abs(z);
      if(h[i+2]>0 || w<=3 || w>=19 || y<=38.5 || y>=67) continue;
      const front=f ? smooth((x-2)/5) : smooth((32-x)/8)*smooth((x-12)/5);
      const hand=f && z>0 ? 1-smooth((y-50)/5)*smooth((8-x)/4) : 1;
      const mask=front*hand*(f?smooth((w-3)/2.5):1)*smooth((19-w)/8.5)
                *smooth((y-38.5)/8.5)*smooth((67-y)/11);
      if(!mask) continue;
      active[i/3]=1;
      data.push(i,mask,Math.sign(z));
    }
    // One ring for changed normals, a second for their incident faces.
    const ring=active.slice(), faces=[], normalFaces=[], vertices=[];
    for(let k=0;k<idx.length;k+=3) {
      const i=idx[k],j=idx[k+1],l=idx[k+2];
      if(active[i] || active[j] || active[l]) {
        ring[i]=ring[j]=ring[l]=1;
        faces.push(3*i,3*j,3*l);
      }
    }
    for(let k=0;k<idx.length;k+=3) {
      const i=idx[k],j=idx[k+1],l=idx[k+2];
      if(ring[i] || ring[j] || ring[l]) normalFaces.push(3*i,3*j,3*l);
    }
    for(let i=0;i<ring.length;i++) if(ring[i]) vertices.push(3*i);
    return {g,a,f,data:new Float32Array(data),faces:new Uint32Array(faces),
      normalFaces:new Uint32Array(normalFaces),vertices:new Uint32Array(vertices),
      next:new Int32Array(data.length),correction:new Float32Array(data.length),
      hits:new Float32Array(data.length),sums:new Float32Array(a.length)};
  }
  const m=patch(bodySkins[0],false), f=patch(bodySkins[1],true);

  function load({a,data,f},amount,hard,fit) {
    const width=4.6+Math.max(0,fit)*1.3;
    for(let k=0;k<data.length;k+=3) {
      const i=data[k],side=data[k+2],y=a[i+1],z=a[i+2]*side;
      const lower=smooth((55-y)/10);
      const weight=data[k+1]*amount*smooth((z-3)/width);
      // Broad thigh follow-through. The lateral roll falls off before the
      // waist and inner seam and is applied before measuring separation.
      if(!f) a[i]-=weight*(1.72+1.05*lower+.3*hard+fit*(.48+.55*lower)+(isIris?2.12:0));
      else a[i]+=weight*lower*(.42+.23*fit)*smooth((y-40)/5);
      const roll=weight*(f?1:.6)*(.9+.45*hard)*smooth((y-39)/7)*smooth((62-y)/7);
      a[i+1]+=roll*.33*Math.tanh((y-51)/4);
      a[i+2]+=roll*side*.44*Math.tanh((z-7)/3);
    }
  }

  // Bin the query vertices, then visit only triangles covering their YZ
  // cells. Barycentric evaluation retains sub-cell accuracy on both skins.
  function solve({a,data,next,correction,f,hits},other) {
    heads.fill(-1);
    correction.fill(0);
    for(let k=0;k<data.length;k+=3) {
      const i=data[k],y=a[i+1]-41,z=a[i+2]+15;
      if(y<0 || y>=H || z<0 || z>=W) continue;
      const cell=(y|0)*W+(z|0);
      next[k]=heads[cell];heads[cell]=k;
    }
    const b=other.a,tri=other.faces;
    for(let t=0;t<tri.length;t+=3) {
      const i=tri[t],j=tri[t+1],l=tri[t+2];
      const y=b[i+1],z=b[i+2],u=b[j+1]-y,v=b[j+2]-z,s=b[l+1]-y,w=b[l+2]-z;
      if(y<39 || y>63 || z<-17 || z>17) continue;
      const det=u*w-v*s;
      if(Math.abs(det)<1e-7) continue;
      const y0=Math.max(0,Math.floor(Math.min(y,b[j+1],b[l+1])-41));
      const y1=Math.min(H-1,Math.floor(Math.max(y,b[j+1],b[l+1])-41));
      const z0=Math.max(0,Math.floor(Math.min(z,b[j+2],b[l+2])+15));
      const z1=Math.min(W-1,Math.floor(Math.max(z,b[j+2],b[l+2])+15));
      for(let row=y0;row<=y1;row++) for(let col=z0;col<=z1;col++) {
        for(let k=heads[row*W+col];k!==-1;k=next[k]) {
          const q=data[k],dy=a[q+1]-y,dz=a[q+2]-z;
          const h=(dy*w-dz*s)/det,r=(dz*u-dy*v)/det;
          if(h<0 || r<0 || h+r>1) continue;
          const x=b[i]+h*(b[j]-b[i])+r*(b[l]-b[i]);
          const d=(f?a[q]-x:x-a[q])+clearance(a[q+1]);
          if(d<=-.33) continue;
          // C1 positive part of penetration. The inner edge is supported
          // more firmly so that the middle stays on the attachment rig.
          const pressure=d<.33 ? (d+.33)*(d+.33)/1.32 : d;
          const flex=.58*smooth((Math.abs(a[q+2])-3)/3.3);
          const move=pressure*(f?flex:1-flex);
          if(move<=correction[k]) continue;
          correction[k]=move;
          hits[k]=t;hits[k+1]=h;hits[k+2]=r;
        }
      }
    }
  }
  function apply({a,data,f,correction}) {
    for(let k=0;k<data.length;k+=3) a[data[k]]+=f?-correction[k]:correction[k];
  }
  // Only X changed under pressure. Reuse the same barycentric weights
  // to remove any residual overlap caused by the two different meshes.
  function separate({a,data,hits,correction,f},{a:b,faces}) {
    for(let k=0;k<data.length;k+=3) {
      if(!correction[k]) continue;
      const t=hits[k],h=hits[k+1],r=hits[k+2];
      const q=data[k],i=faces[t],j=faces[t+1],l=faces[t+2];
      const x=b[i]+h*(b[j]-b[i])+r*(b[l]-b[i]);
      const margin=clearance(a[q+1]);
      if(f) a[q]=Math.min(a[q],x-margin);
      else a[q]=Math.max(a[q],x+margin);
    }
  }
  // Match Three.js area-weighted normals on the affected one-ring.
  function finish({a,g,normalFaces,vertices,sums}) {
    const n=g.attributes.normal.array;
    sums.fill(0);
    for(let k=0;k<normalFaces.length;k+=3) {
      const i=normalFaces[k],j=normalFaces[k+1],l=normalFaces[k+2];
      const x=a[j]-a[i],y=a[j+1]-a[i+1],z=a[j+2]-a[i+2];
      const u=a[l]-a[i],v=a[l+1]-a[i+1],w=a[l+2]-a[i+2];
      const X=y*w-z*v,Y=z*u-x*w,Z=x*v-y*u;
      for(let t=k;t<k+3;t++) {
        const q=normalFaces[t];
        sums[q]+=X;sums[q+1]+=Y;sums[q+2]+=Z;
      }
    }
    for(let k=0;k<vertices.length;k++) {
      const i=vertices[k],x=sums[i],y=sums[i+1],z=sums[i+2];
      const scale=1/(Math.sqrt(x*x+y*y+z*z)||1);
      n[i]=x*scale;n[i+1]=y*scale;n[i+2]=z*scale;
    }
    g.attributes.normal.needsUpdate=g.attributes.position.needsUpdate=true;
  }
  return function compressBodies({p,hard,gap,impact,drive,spread}) {
    if(gap>0 || !(impact>0) || p<=.76) return;
    const amount=impact*smooth((p-.76)/.24);
    // Spread and drive change the resting gap most at the lower edge.
    const fit=.9*(drive-.5)+.47*(spread-.57-.34*hard);
    load(m,amount,hard,fit);load(f,amount,hard,fit);
    solve(m,f);solve(f,m);
    apply(m);apply(f);
    separate(m,f);separate(f,m);
    finish(m);finish(f);
  };
}
