import { BufferGeometry, Float32BufferAttribute, Color } from 'three';

// A small library of profiles. All detail on one monument shares one indexed
// draw, including the reflection of its own votive and the brass fittings.
export class Stone {
  pos=[]; colours=[]; index=[]; finish=[]; uv=[]; local=[];
  paint=new Color();
  face(vertices,hex,kind=0) {
    const start=this.pos.length/3, col=this.paint.setHex(hex);
    for(const [x,y,z] of vertices) {
      this.pos.push(x,y,z);
      const k=y<.065 ? .55 : 1;
      this.colours.push(k*col.r,k*col.g,k*col.b);
      this.finish.push(kind);
    }
    for(let i=2;i<vertices.length;i++) this.index.push(start,start+i-1,start+i);
  }

  // Counterclockwise outline in the front elevation, extruded in depth.
  slab(path,z,depth,hex,kind=0) {
    const a=path.map(([x,y])=>[x,y,z+depth/2]);
    const b=path.map(([x,y])=>[x,y,z-depth/2]);
    this.face(a,hex,kind);
    this.face(b.slice().reverse(),hex,kind);
    for(let i=0;i<path.length;i++) {
      const j=(i+1)%path.length;
      this.face([a[i],b[i],b[j],a[j]],hex,kind);
    }
  }

  box(x,y,z,w,h,d,hex,kind) {
    const a=x-w/2,b=x+w/2;
    this.slab([[a,y],[b,y],[b,y+h],[a,y+h]],z,d,hex,kind);
  }

  drum(x,y,z,r,top,h,hex,kind=0,n=8,phase=0) {
    const ring=(r,y)=>Array.from({length:n},(_,i)=>{
      const t=phase+i*2*Math.PI/n;
      return [x+r*Math.cos(t),y,z+r*Math.sin(t)];
    });
    const low=ring(r,y),high=ring(top,y+h);
    this.face(high.slice().reverse(),hex,kind);
    for(let i=0;i<n;i++) {
      const j=(i+1)%n;
      this.face([low[i],high[i],high[j],low[j]],hex,kind);
    }
  }

  geometry(cx,cy,cz) {
    for(let i=0;i<this.pos.length;i+=3) {
      this.local.push(this.pos[i]-cx,this.pos[i+2]-cz);
      this.uv.push(this.pos[i+1]-cy,0);
    }
    const geo=new BufferGeometry();
    for(const [key,arr,n] of [['position',this.pos,3],['color',this.colours,3],['surf',this.finish,1],
      ['uv',this.uv,2],['uv1',this.local,2]]) geo.setAttribute(key,new Float32BufferAttribute(arr,n));
    geo.setIndex(this.index);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }
}
