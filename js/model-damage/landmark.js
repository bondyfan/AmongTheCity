import { Box3, Ray, Triangle, Vector3 } from 'three';
import { K } from '../landmarkskit.js';
import { aperture, clipTriangle, insideCut, replaceTriangles } from './cuts.js';

const a=new Vector3(),b=new Vector3(),c=new Vector3(),point=new Vector3(),ray=new Ray();
const triangle=new Triangle(a,b,c);
const blockSize=192;

// A blast inside an existing opening may intersect the original triangles
// without removing anything. In barycentric coordinates each intact face
// has twice-area 1, independent of its orientation or size.
function removedFraction(vertices) {
  let removed=1;
  for(let i=0;i<vertices.length;i+=3) {
    const p=vertices[i],q=vertices[i+1],r=vertices[i+2];
    removed-=Math.abs((q[3]-p[3])*(r[4]-p[4])-(q[4]-p[4])*(r[3]-p[3]));
  }
  return removed;
}

// Kit.pane puts the glazing grid in uv1, in eighths of a light. Winding
// depends on the facade normal. Recover the actual axes from the UV corners.
function lights(surface,start,key) {
  const uv=surface.source.uv1;
  let right,top;
  for(let i=start+1;i<start+6;i++){
    if(!uv.getY(i) && uv.getX(i))right=i;
    if(!uv.getX(i) && uv.getY(i))top=i;
  }
  if(!right||!top)return [];
  const cols=Math.round(uv.getX(right)*8),rows=Math.round(uv.getY(top)*8);
  const corner=surface.vertex(start,new Vector3());
  const step=surface.vertex(right,new Vector3()).sub(corner).divideScalar(cols);
  const height=(surface.vertex(top,new Vector3()).y-corner.y)/rows;
  const yaw=Math.atan2(-step.z,step.x),hx=step.length()/2-.034,hy=height/2-.034;
  if(!(hx>0 && hy>0))return [];
  const result=[];
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const p=corner.clone().addScaledVector(step,i+.5);
    const box={x:p.x,y:p.y+height*(j+.5),z:p.z,hx,hy,hz:.014,yaw,
      kind:'glass',paneId:key+'.'+i+'.'+j};
    box.planes=aperture(box);
    result.push(box);
  }
  return result;
}

function blocks(surface,model) {
  const list=[];
  for(let start=model.first;start<model.end;start+=blockSize){
    const end=Math.min(start+blockSize,model.end),bounds=new Box3();
    for(let i=start;i<end;i++)bounds.expandByPoint(surface.vertex(i,a));
    list.push({start,end,bounds});
  }
  return list;
}

function near(bounds,p,r) {
  return p.x+r>=bounds.min.x && p.x-r<=bounds.max.x && p.z+r>=bounds.min.z &&
    p.z-r<=bounds.max.z && p.y+r>=bounds.min.y && p.y-r<=bounds.max.y;
}
const reaches=(bounds,max)=>ray.intersectBox(bounds,point) &&
  (bounds.containsPoint(ray.origin)||point.distanceToSquared(ray.origin)<=max*max);

export class LandmarkSurface {
  cuts=new Map();
  constructor(damage,mesh,ranges) {
    this.damage=damage;
    this.mesh=mesh;
    this.source={...mesh.geometry.attributes};
    mesh.updateWorldMatrix(true,false);
    this.matrix=mesh.matrixWorld.clone();
    const g=mesh.geometry;
    if(!g.boundingBox)g.computeBoundingBox();
    this.bounds=g.boundingBox.clone().applyMatrix4(this.matrix);
    this.models=ranges.map(r=>({...r,windows:new Map(),holes:[]}));
  }
  vertex(i,v) {return v.fromBufferAttribute(this.source.position,i).applyMatrix4(this.matrix);}
  load(m) {
    if(m.blocks)return;
    m.blocks=blocks(this,m);
    m.panes.forEach((start,j)=>{
      const cells=lights(this,start,'lm.'+m.id+'.'+j);
      if(cells.length) {
        m.windows.set(start,cells);
        m.windows.set(start+3,cells);
      }
    });
  }
  restore() {
    if([...this.damage.shots.keys()].some(id=>this.owns(id)) ||
       [...this.damage.blasts.values()].some(h=>near(this.bounds,h,h.r)))this.refresh();
  }
  owns(id) {return this.models.some(m=>id.startsWith('lm.'+m.id+'.'));}
  shot(id) {if(this.owns(id))this.refresh();}
  blast(h) {if(near(this.bounds,h,h.r))return this.refresh();}
  refresh() {
    const changes=new Map();
    let removed=0;
    const hits=[...this.damage.blasts.values()].filter(h=>near(this.bounds,h,h.r));
    const dirty=this.cuts.size;
    this.cuts.clear();
    for(const m of this.models){
      this.load(m);
      m.holes=[];
      for(const {start,end,bounds} of m.blocks){
        const nearby=hits.filter(h=>near(bounds,h,h.r));
        for(let i=start;i<end;i+=3){
          const cells=m.windows.get(i);
          if(!cells && (m.protected || !nearby.length))continue;
          this.vertex(i,a);this.vertex(i+1,b);this.vertex(i+2,c);
          const cuts=[];
          if(cells) {
            for(const box of cells){
              if(this.damage.broken(box.paneId,box) || nearby.some(h=>
                Math.hypot(box.x-h.x,box.y-h.y,box.z-h.z)<=h.r+Math.min(.8,box.hy,box.hx)))
                cuts.push(box.planes);
            }
          }
          if(!m.protected)for(const h of nearby){
            triangle.closestPointToPoint(point.set(h.x,h.y,h.z),point);
            if(Math.hypot(point.x-h.x,point.y-h.y,point.z-h.z)>h.r)continue;
            cuts.push(h.planes);
            if(!m.holes.includes(h))m.holes.push(h);
          }
          if(!cuts.length)continue;
          this.cuts.set(i,cuts);
          const vertices=clipTriangle(a,b,c,cuts);
          removed+=removedFraction(vertices);
          changes.set(i,vertices);
        }
      }
    }
    if(dirty||changes.size)replaceTriangles(this.mesh.geometry,this.source,changes);
    const damaged=removed>(this.removed??0)+1e-6;
    this.removed=removed;
    return damaged;
  }
  trace(o,d,max) {
    ray.origin.copy(o);ray.direction.copy(d);
    if(!reaches(this.bounds,max))return;
    let best;
    for(const m of this.models){
      this.load(m);
      for(const {start,end,bounds} of m.blocks){
        if(!reaches(bounds,max))continue;
        for(let i=start;i<end;i+=3){
          this.vertex(i,a);this.vertex(i+1,b);this.vertex(i+2,c);
          if(!ray.intersectTriangle(a,b,c,false,point))continue;
          const distance=point.distanceTo(ray.origin);
          if(distance>max || (best && distance===max) || this.cuts.get(i)?.some(p=>insideCut(p,point)))continue;
          const normal=triangle.getNormal(new Vector3());
          if(normal.dot(d)>0)normal.negate();
          const pane=m.windows.get(i)?.find(p=>insideCut(p.planes,point));
          const metal=m.windows.has(i)||Math.round(this.source.uv.getX(i)*16)===K.metal;
          best={distance,point:point.clone(),normal,kind:'solid',owner:this,
            box:pane?{...pane}:{kind:'wall'},section:!pane&&metal?-1:undefined};
          max=distance;
        }
      }
    }
    return best;
  }
}
