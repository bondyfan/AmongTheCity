import { BASE,local } from '../palac/plan.js';
import { garage,inRamp,threshold,bottom } from '../palac/garage-plan.js';
import { indoorProfiles } from '../indoor-light/profiles.js';
import { inLobby } from '../anti-strike/hall-site.js';

const room={profile:'room-person'}, hall={profile:'hall-person'}, club={profile:'club-person'};
const stores=new WeakMap(), decks=new WeakMap();

// Resolve at the actor's feet. A spectator can see people on both sides of
// glass, or on two storeys of the same building, in one frame.
export function personLight(world,x,y,z) {
  if(!world || !Number.isFinite(y))return null;
  const {interiors,clubs,airport}=world, mall=interiors?.palac;
  // Test the actual cabin, even when it passes over other people. The
  // collision deck alone would also include the exterior boarding steps.
  if(airport?.flight?.hooks?.inside?.(x,z,y))return hall;
  if(world.rideDeck?.inside?.(x,z,y))return world.rideDeck.passengerLight?.(x,z) ?? hall;
  if(world.storyCoach?.inside?.(x,z,y))return hall;
  if(world.antiStrike?.building && inLobby({x,z},y))return hall;
  if(mall?.ready && y>=bottom-.55 && y<BASE-1.6){
    // The parking slab extends beyond the footprint of the shopping centre.
    // The approach past the tunnel portal is open to the sky.
    const {u,v}=local(x,z);
    if(garage(u,v) || (v<threshold && inRamp(u,v))){
      const power=mall.k?.lighting?.power;
      if(!power)return hall;
      if(!decks.has(power))decks.set(power,{profile:'parking-person',uniforms:{mallPower:power}});
      return decks.get(power);
    }
  }
  if(clubs?.inside?.(x,z,y)){
    const site=clubs.near;
    if(site?.terrace?.(x,z,y))return null;
    const light=indoorProfiles.get(site?.room);
    return light?.profile==='dance-person'?light:club;
  }
  if(world.brezuvky?.inside?.(x,z,y))return club;
  const store=world.stores?.at?.(x,z);
  if(store && y>=store.base+store.site.floor-.55 && y<world.stores.lid(x,z)){
    const uniforms=store.fx?.lighting?.uniforms, root=store.fx?.group;
    if(!uniforms || !root)return hall;
    if(!stores.has(uniforms))stores.set(uniforms,{profile:'store-person',uniforms,root});
    return stores.get(uniforms);
  }
  if(airport?.covered?.(x,z) && y<airport.lid(x,z)){
    const floor=airport.floor(x,z,y+.6);
    if(Number.isFinite(floor) && y>=floor-.55)return hall;
  }
  if(world.stationPassages?.inside?.(x,z,y))return hall;
  const model=interiors?.modelAt?.(x,z), plan=model?.plan;
  if(!plan || y<plan.y0-.55 || y>=plan.top-.1)return null;
  if(model===mall){
    if(y<BASE-.55)return hall;
    return mall.k?.lighting?.visitor ?? hall;
  }
  return room;
}

export class IndoorPeople {
  roots=new Map();
  begin(world,player,scene) {
    this.roots.clear();
    this.world=world;
    this.player=player;
    this.scene=scene;
  }
  forMesh(o,m) {
    if(!this.world || o.isSprite || m.isShaderMaterial || m.userData?.heldWeapon)return null;
    const parent=o.parent;
    if(!parent)return null;
    let root=parent.isCitizen || parent.isFirstPerson ? parent : parent.parent;
    if(parent.isBone || root?.isBone){
      while(root?.isBone)root=root.parent;
      if(!root?.isCitizen)root=root?.parent;
    }
    if(root?.isFirstPerson && root.parent===this.scene && this.player?.pos){
      if(!this.roots.has(root)){
        const {pos,y}=this.player;
        this.roots.set(root,personLight(this.world,pos.x,y,pos.z));
      }
      return this.roots.get(root);
    }
    if(!root?.isCitizen)return null;
    if(!this.roots.has(root)){
      const p=root.matrixWorld.elements;
      this.roots.set(root,root.parent?.passengerLight ?? indoorProfiles.get(root) ?? personLight(this.world,p[12],p[13],p[14]));
    }
    return this.roots.get(root);
  }
  // One distant avatar can represent several walkers. Split only the colour
  // draw at a lighting boundary, keeping pose offsets and shadow ranges.
  walkers(draws,queue,draw,o,stride,reserve) {
    const {first,count}=draw, data=draws.instances,eye=draws.camera.position;
    let start=first,previous=null;
    for(let i=first;i<=first+count;i++){
      const k=i*stride+12;
      const light=i<first+count ? personLight(this.world,data[k]+eye.x,data[k+1]+eye.y,data[k+2]+eye.z) : null;
      if(i===first){previous=light;continue;}
      if(light===previous && i<first+count)continue;
      if(start===first && i===first+count && !previous){
        queue.push(draw);
        return;
      }
      const part={...draw,first:start,count:i-start,kind:data[start*stride+27]};
      if(previous)draws.venues.pack(draws,part,o,previous,stride,reserve);
      queue.push(part);
      start=i;
      previous=light;
    }
  }
}
