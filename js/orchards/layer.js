import * as T from 'three';
import { climate } from '../climate.js';
import { CHUNK } from '../config.js';
import { instance, upload } from '../forest-batches.js';
import { groundOf, tagSpecies, tagVariant, rnd } from '../treeshapes.js';
import { nearTreeMaterial } from '../treeshader.js';
import { OrchardSurvey } from './stream.js';
import { crownKey } from './plant.js';
import { bearingWood, verge } from './models.js';

// Non-leap crop day from the same clock as LPIS. 1 = bloom, 2 = fruit.
// The cherry crop disappears first, late apples stay well into autumn.
export function phase(kind,day,bare) {
  if(bare)return 0;
  if(day>=[94,89,85,87,75,82,106,135][kind] && day<=[137,132,126,126,113,120,133,164][kind])return 1;
  return day>=[181,186,149,183,156,169,194,195][kind] && day<=[280,267,204,258,218,237,270,279][kind]?2:0;
}

const mat=new T.Matrix4(),foot=new T.Matrix4(),colour=new T.Color();
const channel=(value,target,k,mask)=>((Math.round(value+(target-value)*k)&~mask)|(value&mask));

export function colourCrown(crown,origin,phases) {
  const fruit=crown.userData.orchard;
  if(!fruit)return;
  const a=crown.instanceMatrix.array, col=crown.instanceColor;
  for(let i=0;i<crown.count;i++) {
    const key=crownKey(origin.x+a[i*16+12],origin.z+a[i*16+14]);
    const v=fruit[key];
    if(v===undefined)continue;
    const kind=v>>>24;
    const k=phases[kind]===1 && kind<6 ? .24+.23*rnd(key,3) : 0;
    // Keep species and variant in their original low bits. The same bytes
    // are used for collisions, the near model, sprays and distant atlas.
    const r=channel((v>>16)&255,250,k,3);
    const g=channel((v>>8)&255,kind===5?76:112,k,1);
    const b=channel(v&255,kind===0||kind===5?225:189,k,3);
    col.setXYZ(i,r/255,g/255,b/255);
  }
  col.needsUpdate=true;
}

export class OrchardLayer {
  batches=new Map();
  phases=[];
  band=new T.Vector4();
  count=0;
  constructor(scene,world) {
    this.world=world;
    this.root=new T.Group();
    this.root.name='orchard-detail';
    scene.add(this.root);
    if(world.city?.gridDir && world.city.manifestTiles)this.survey=new OrchardSurvey(world);
  }

  tint(crown,origin) {
    if(this.flowering)colourCrown(crown,origin,this.phases);
  }

  update(trees,camera,active) {
    const {world,survey}=this;
    if(survey?.retry && performance.now()>=survey.retry)survey.resume();
    const day=climate.cropDay??196;
    const change=day!==this.day || climate.bare!==this.bare || trees.ultra!==this.ultra;
    if(change) {
      this.day=day;this.bare=climate.bare;this.ultra=trees.ultra;
      const before=this.phases;
      this.phases=Array.from({length:8},(_,k)=>phase(k,day,this.bare));
      this.flowering=this.phases.includes(1);
      if(this.phases.some((p,i)=>(p===1)!==(before[i]===1))) {
        for(const group of world.built.values()) {
          const info=group && trees.info.get(group);
          if(info?.crown.userData.orchard)colourCrown(info.crown,group.position,this.phases);
        }
        trees._sig=null;
        trees._age=1;
      }
      this.clear();
    }
    const show=active && trees.gpu && !this.bare && world.mats.trees!==false;
    this.root.visible=show;
    if(!show){if(this.batches.size)this.clear();this.x=Infinity;return}
    const {x,z}=camera.position;
    const radius=Math.min(this.ultra?30:20,trees.radius*.65);
    const range=Math.min(radius,trees.rNow*.89);
    this.band.set(x,z,range*.62,range);
    if(!change && this.sig===trees._sig && this.appliedGrass===this.grass && radius===this.radius &&
        (x-this.x)**2+(z-this.z)**2<2.25)return;
    this.sig=trees._sig;this.appliedGrass=this.grass;
    this.x=x;this.z=z;this.radius=radius;this.count=0;
    const ax=Math.round(x/16)*16,az=Math.round(z/16)*16;
    this.root.position.set(ax,0,az);
    for(const mesh of this.batches.values())mesh.count=0;
    // No persistent list of trees. Only unpack tagged crowns close enough
    // to see fruit. A replaced chunk or a late road changes the signature.
    const r=radius+3;
    for(let i=Math.floor((x-r)/CHUNK);i<=Math.floor((x+r)/CHUNK);i++)
      for(let j=Math.floor((z-r)/CHUNK);j<=Math.floor((z+r)/CHUNK);j++) {
        const group=world.built.get(i+','+j);
        if(!group?.visible)continue;
        const info=trees.info.get(group);
        if(!info?.crown.userData.orchard || !info.crown.visible)continue;
        this.collect(group.position,info,trees,ax,az,r);
      }
    for(const mesh of this.batches.values())upload(mesh);
    if(!this.count && this.batches.size)this.clear();
  }

  collect(origin,{crown,fold},trees,ax,az,r) {
    const a=crown.instanceMatrix.array,fruit=crown.userData.orchard;
    for(let i=0;i<crown.count;i++) {
      const o=i*16,x=origin.x+a[o+12],z=origin.z+a[o+14];
      if(!(a[o]||a[o+1]||a[o+2]))continue;
      const d2=(x-this.x)**2+(z-this.z)**2;
      if(d2>r*r)continue;
      const key=crownKey(x,z),v=fruit[key];
      if(v===undefined)continue;
      this.count++;
      mat.fromArray(a,o);
      const e=mat.elements;
      for(let j=0;j<12;j++)e[j]/=fold;
      e[12]=x-ax;e[13]+=origin.y;e[14]=z-az;
      const kind=v>>>24,sp=tagSpecies(v>>16,v),model=sp*2+tagVariant(v>>8);
      const phase=this.phases[kind];
      if(phase && e[5]>.84) {
        const k=model*8+kind;
        let mesh=this.batches.get(k);
        if(!mesh) {
          const g=trees.pools.get(model)?.geometry;
          if(!g)continue;
          const material=this.material??=nearTreeMaterial();
          material.userData.coppice=this.band;
          material.side=T.DoubleSide;
          mesh=this.batch(k,bearingWood(g,kind,phase===1,this.ultra),material);
          mesh.userData.treePool=true;
          mesh.frustumCulled=false;
        }
        instance(mesh,mat,colour.setRGB(((v>>16)&255)/255,((v>>8)&255)/255,(v&255)/255));
      }
      if(!this.grass || d2>this.radius**2)continue;
      const height=groundOf(sp);
      const scale=(.65+rnd(key,11)*.52)*(1-T.MathUtils.smoothstep(Math.sqrt(d2),this.radius*.52,this.radius));
      if(scale<.06)continue;
      const bed=this.batches.get(-1)??this.batch(-1,verge(),
        this.bed??=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
      foot.makeRotationY(rnd(key,3)*Math.PI*2).scale(_scale.setScalar(scale));
      foot.setPosition(e[12]-height*e[4],e[13]-height*e[5],e[14]-height*e[6]);
      instance(bed,foot,colour.setRGB(.86+climate.autumn*.32,1-climate.autumn*.4,.92).multiplyScalar(.69+rnd(key,7)*.4));
    }
  }

  batch(k,geometry,material) {
    const mesh=new T.InstancedMesh(geometry,material,64);
    mesh.name=k<0?'orchard-grass':'orchard-bearing-wood';
    mesh.count=0;
    mesh.receiveShadow=true;
    this.batches.set(k,mesh);
    this.root.add(mesh);
    return mesh;
  }

  clear() {
    for(const mesh of this.batches.values()){
      mesh.removeFromParent();mesh.geometry.dispose();mesh.dispose();
    }
    this.batches.clear();this.count=0;this.x=Infinity;
  }

  dispose() {
    this.survey?.dispose();this.clear();this.material?.dispose();this.bed?.dispose();
    this.root.removeFromParent();
  }
}
const _scale=new T.Vector3();
