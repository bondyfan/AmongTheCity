import { Color, MathUtils, Matrix4, Vector2, Vector4 } from 'three';
import { CHUNK } from './config.js';
import { rnd, SP, crownColor } from './treeshapes.js';
import { Soup } from './treemodels.js';
import { nearTreeMaterial, treeDepthMaterial } from './treeshader.js';
import { growthBounds } from './webgpu/tree-ultra.js';
import { batch, instance, upload } from './forest-batches.js';
import { BedSurvey, moisture } from './forest-habitat.js';
import { inTreeRoad } from './tree-roads.js';
import { maintained } from './brezuvky/site.js';

const TAU=Math.PI*2, ROOT=-1.24;
const matrix=new Matrix4(), colour=new Color(), neighbours=[];

// A hazel stool has several arching canes. A young tree has a leader
// with a few successively shorter side branches. Both keep their wood in
// winter. Build these four templates once, in the same space as the trees.
export function coppiceModel(variant,bare=false) {
  const tree=variant>=2, base=ROOT;
  const s=new Soup(base), stems=[];
  let step=0;
  const roll=()=>rnd(893+variant*471,++step);
  const bark=[.145,.112,.076],twig=[.067,.049,.026];
  const axis=y=>[(y-base)*.065,y,(y-base)*-.044];
  if(tree)stems.push([[0,base-.12,0,.043],[...axis(-.67),.038],[...axis(.16),.026],[...axis(.94),.004]]);
  const arms=tree?6:5;
  let seed=0;
  const shape=()=>rnd(279+variant*167,++seed);
  const mass=(p,w,h)=>{if(!bare)s.lobe(...p,w,h,w*.85,1,shape,.28);};
  for(let i=0;i<arms;i++) {
    const f=i/arms,a=i*2.4+roll()*.75,c=Math.cos(a),d=Math.sin(a);
    const y=tree ? -.97+f*1.35 : base-.12;
    const start=tree?axis(y):[.066*c,y,.066*d];
    const r=(.57+.24*roll())*(tree?1-.59*f:1-.23*f);
    const tip=tree ? y+.25+.27*roll() : -.19+.7*f+.29*roll();
    const side=roll()<.5?-1:1;
    const elbow=[r*c*.51-.13*d*side,y+(tip-y)*(.4+.37*roll()),r*d*.51+.13*c*side];
    const end=[r*c,tip,r*d];
    const low=!tree && i%2===0;
    const split=[elbow[0]-.38*d*side,low ? -.78+.32*roll() : tip+.14+.21*roll(),elbow[2]+.38*c*side];
    stems.push([[...start,tree?.021:.033],[...elbow,.016],[...end,.003]]);
    mass(end,.36+.17*roll(),tree?.31:.49);
    if(low || (tree && i%3===0)) {
      stems.push([[...elbow,.012],[...split,.002]]);
      mass(split,low?.48:.33,low?.45:.32);
    }
  }
  if(tree)mass(axis(.72),.35,.39);
  for(const stem of stems)s.tube(stem,3,bark,twig);
  const g=s.finish(.41);
  growthBounds(g);
  return g;
}

// Jittered parent plants seed a handful of shorter neighbours. Evaluate
// safety at each final root, even if the group straddles a path or water.
const STEP=7.5, SIDE=CHUNK/STEP;
function onWood(cells,x,z) {
  const i=Math.floor(x/CHUNK),j=Math.floor(z/CHUNK);
  return cells.get(i+','+j)?.wood?.[(Math.floor(z)-j*CHUNK)*CHUNK+Math.floor(x)-i*CHUNK];
}

function inMask(cell,x,z) {
  const i=Math.floor(x)-cell.cx*CHUNK,j=Math.floor(z)-cell.cz*CHUNK;
  return i<0 || j<0 || i>=CHUNK || j>=CHUNK || cell.wood[j*CHUNK+i];
}

// Evaluate the metre mask inside this cell once. Only plants whose
// envelope crosses the boundary need to consult a neighbouring mask.
function plantSites(survey,cell) {
  const sites=[], {world}=survey;
  const x0=cell.cx*CHUNK,z0=cell.cz*CHUNK;
  // Inspect one extra row for clumps spreading into this chunk. The root
  // owns the result, so loading a neighbour never duplicates a plant.
  for(let u=-1;u<=SIDE;u++)for(let v=-1;v<=SIDE;v++) {
    const i=cell.cx*SIDE+u,j=cell.cz*SIDE+v;
    const id=(Math.imul(i,1640531513)^Math.imul(j,10368889))>>>0;
    const key=id%1000003,random=k=>rnd(key,k);
    const x=(i+random(1))*STEP,z=(j+random(2))*STEP;
    const wet=moisture(x,z);
    const drift=.53+.24*Math.sin(.096*x-.13*z)+.26*Math.sin(.173*z+.057*x)+.44*(wet-.48);
    // Breaks in the canopy along streams, clearings and paths receive
    // more light. Bias the parent site, never fill every metre of an edge.
    const edge=!inMask(cell,x-6,z) || !inMask(cell,x+6,z) ||
      !inMask(cell,x,z-6) || !inMask(cell,x,z+6);
    if(random(3)>drift+(edge?.26:.08))continue;
    const n=1+Math.floor(random(4)*3.9);
    const yaw=random(5)*TAU;
    for(let k=0;k<n;k++) {
      const a=yaw+k*2.38+random(6+k);
      const reach=k ? 1.37+3.01*random(10+k) : 0;
      const px=x+Math.sin(a)*reach,pz=z+Math.cos(a)*reach;
      if(px<x0 || pz<z0 || px>=x0+CHUNK || pz>=z0+CHUNK || !inMask(cell,px,pz))continue;
      const tree=random(14+k)<(k?.27:.65);
      const height=(tree?3.05+4.18*random(18+k):1.47+2.01*random(18+k))*(k?.79:1);
      const r=tree?.6+.17*height:.53+.34*height;
      const pad=r*.84;
      if(!inMask(cell,px-pad,pz) || !inMask(cell,px+pad,pz) ||
         !inMask(cell,px,pz-pad) || !inMask(cell,px,pz+pad))continue;
      const border=Math.min(px-x0,pz-z0,x0+CHUNK-px,z0+CHUNK-pz)<=pad;
      if(world.brezuvky && maintained(px,pz))continue;
      const y=survey.surface(cell,px,pz);
      if(!Number.isFinite(y) || world.antiStrike?.paved?.(px,pz,r) || world.antiStrike?.solid(px,y+.35,pz) ||
         world.trunks?.near?.(px,pz,.49,y,neighbours))continue;
      const {roads}=survey.area(cell);
      if(roads && inTreeRoad(roads,{x:px,z:pz,stand:true,base:y,height,radius:1.55*r},null,world.terrain))continue;
      const variant=Number(random(22+k)<.5);
      const sp=tree ? (variant?SP.MAPLE:SP.LINDEN) : (variant?SP.ROBINIA:SP.OAK);
      sites.push({x:px,y,z:pz,r,check:border?pad:0,depth:r*(.72+.41*random(26+k)),h:height/(1-ROOT),
        c:Math.cos(a),s:Math.sin(a),sp,variant,model:variant+2*tree,light:.011+.066*random(30+k)-.036*wet});
    }
  }
  return sites;
}

export function coppiceSites(survey,cells,cell,cache) {
  let sites=cache?.get(cell);
  if(!sites) {
    sites=plantSites(survey,cell);
    cache?.set(cell,sites);
  }
  return sites.filter(({x,z,check:d})=>!d ||
    (onWood(cells,x-d,z) && onWood(cells,x+d,z) && onWood(cells,x,z-d) && onWood(cells,x,z+d)));
}

// The regrowth has no far card or close spray replacement. Use the same
// tree shader with a separate visibility band for both WebGL passes.
function withBand(material,band) {
  const patch=material.onBeforeCompile;
  const near={value:band},spray={value:new Vector2()};
  material.onBeforeCompile=shader=>{
    patch(shader);
    shader.uniforms.uTreeNear=near;
    shader.uniforms.uTreeSpray=spray;
  };
  material.userData.coppice=band;
  return material;
}

export class Coppice {
  meshes=[];
  sites=new WeakMap();
  active=new Map();
  bands=[new Vector4(),new Vector4()];
  materials=[];
  count=0;

  constructor(scene,world,bare) {
    this.scene=scene;
    this.survey=new BedSurvey(world);
    this.bare=bare;
  }

  update(cells,eye,radius,visible=true) {
    const {x,z}=eye;
    const reach=MathUtils.clamp(radius+12,56,112);
    this.bands[0].set(x,z,reach*.5,reach*.7);
    this.bands[1].set(x,z,reach*.68,reach);
    const {active,survey:{world}}=this;
    let dirty=reach!==this.reach || (this.x-x)**2+(this.z-z)**2>=25;
    const inRange=cell=>{
      const dx=Math.abs((cell.cx+.5)*CHUNK-x)-CHUNK*.5;
      const dz=Math.abs((cell.cz+.5)*CHUNK-z)-CHUNK*.5;
      return visible && dx<reach+16 && dz<reach+16;
    };
    // A replacement ground mesh briefly invalidates its forest mask. If
    // the same woodland is still loaded, keep it until the replacement
    // mask arrives. Never retain a removed or reclassified woodland.
    for(const [key,cell] of active) {
      if(inRange(cell) && (cells.get(key)===cell || (!cells.has(key) &&
         world.built?.get(key) && cell.loaded===world.city.chunkIndex.get(key))))continue;
      active.delete(key);
      dirty=true;
    }
    if(visible)for(const [key,cell] of cells) {
      if(!cell.wood || active.has(key) || !inRange(cell))continue;
      active.set(key,cell);
      dirty=true;
    }
    if(!dirty)return;
    Object.assign(this,{x,z,reach,count:0});
    for(const m of this.meshes)if(m)m.count=0;
    for(const cell of active.values()) {
      for(const o of coppiceSites(this.survey,active,cell,this.sites)) {
        const tier=o.model>>1, band=this.bands[tier];
        if((x-o.x)**2+(z-o.z)**2>(band.w+6)**2)continue;
        let m=this.meshes[o.model];
        if(!m) {
          const pair=this.materials[tier]??={
            mat:withBand(nearTreeMaterial(),band),depth:withBand(treeDepthMaterial('near'),band),
          };
          m=this.meshes[o.model]=batch(this.scene,coppiceModel(o.model,this.bare),pair.mat,'coppice',true);
          m.userData.treePool=true;
          m.frustumCulled=false; // collectTreePool culls the individual crowns for each view.
          m.customDepthMaterial=pair.depth;
        }
        const {r,c,s,h,depth}=o;
        matrix.set(c*r,0,s*depth,o.x, 0,h,0,o.y-ROOT*h, -s*r,0,c*depth,o.z, 0,0,0,1);
        instance(m,matrix,crownColor(o,colour));
        this.count++;
      }
    }
    for(const m of this.meshes)if(m)upload(m);
  }

  dispose() {
    for(const m of this.meshes)if(m) {
      m.removeFromParent();
      m.geometry.dispose();
      m.dispose();
    }
    this.active.clear();
    for(const pair of this.materials)if(pair) {
      pair.mat.dispose();
      pair.depth.dispose();
    }
  }
}
