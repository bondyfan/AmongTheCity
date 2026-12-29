import { indoorProfiles } from '../indoor-light/profiles.js';
import { GARMENT } from './garments.js';
import { DOOR, level, stage } from '../clubs/duplex/plan.js';

// One extra pipeline family. The outdoor fragment and the shadow caster
// never execute the room shaders. Finish numbers stay local to each batch.
export const VENUE=70;
const types=new Map([
  ['store-stone',1],['store-stone-cars',2],['store-ceiling',3],
  ['store-ceiling-restaurant',4],['store-wall',5],['store-fitting',6],
  ['mcdonalds-room',7],['mcdonalds-print',8],['shop-window',9],
  ['gallery-hall',10],['gallery-tile',11],['gallery-pane',12],
  ['shop-retail',13],['shop-fashionPrint',13],['shop-boutique',14],
  ['coco',15],['cocoGlass',16],['gallery-visitor',17],
  ['club-guest',23],['dx-upper',35],
  ['dx-ribbons',24],['dx-wall',25],['halo',26],['shaft',27],['dx-fan',28],
  ['tenement-hall',34],['dx-ball',29],['dx-steel',30],['dx-stanchion',31],['dx-shelf',32],
]);
for(const i of [0,2,3]) {
  types.set('dx-'+i,20);
  types.set('dx-guest-'+i,21);
  types.set('dx-glass-'+i,22);
}
const mirror={profile:'lift-mirror'};
const shopWindow={profile:'shop-window'};
types.set(mirror.profile,33);

export function venueOf(o,m) {
  if(o?.userData?.shopWindow) return shopWindow;
  // Both body LODs are direct children, bags and phones use a hand socket.
  const visitor=o?.parent?.galleryVisitor ?? o?.parent?.parent?.galleryVisitor;
  if(visitor) return visitor;
  const info=o?.userData?.interiorMirror ? mirror : indoorProfiles.get(m);
  return info && types.has(info.profile) ? info : null;
}

// Share the existing pose storage. A room uploads its lamps only once per
// frame, including when hundreds of independently skinned people use them.
// Slots are in mat4 units, aligned exactly as in SceneDraws.pose.
export class VenueData {
  slots=new Map();
  begin(actor,player,club) {
    this.slots.clear();
    this.actor=null;
    this.wash=null;
    if(!actor || club?.base==null || club.ride)return;
    const {x,z}=player.pos;
    const dy=player.y-club.base, i=level(dy);
    if(i===0) {
      const {u,v}=club.p.local(x,z);
      if(Math.abs(dy)>3 || Math.hypot(u-DOOR,v)>7)return;
    } else if(!club.inside(x,z,player.y))return;
    const root=club.floors[Math.min(i,3)]?.root;
    if(root?.visible) {
      this.actor=actor;
      this.wash=indoorProfiles.get(root);
    }
  }
  pack(draws,draw,o,info,stride,reserve) {
    const {profile,uniforms:u}=info, type=types.get(profile);
    let slot=this.slots.get(u);
    if(slot==null && u) {
      const start=draws.boneCount;
      slot=start/16;
      this.slots.set(u,slot);
      const size=u.dxSource ? 64 : u.dealerCars ? 48 : u.shopOrigin ? 32 : 16;
      draws.boneCount+=size;
      const data=draws.bones=reserve(draws.bones,draws.boneCount);
      data.fill(0,start,start+size);
      if(u.shopOrigin) {
        u.shopOrigin.value.toArray(data,start);
        data[start+3]=u.shopExposure.value*u.shopPower.value;
        u.indoorBounds.value.toArray(data,start+4);
        u.shopBounds.value.toArray(data,start+8);
        u.lampTint.value.toArray(data,start+12);
        data[start+15]=u.shopSlope.value;
        u.stoneTint.value.toArray(data,start+16);
        data[start+19]=u.restaurantGlassHeight ?? 0;
        const mat=o.matrixWorld.elements, eye=draws.camera.position;
        // The store root maps its gate-aligned XZ plane to the city.
        data.set([mat[12]-eye.x,mat[13]-eye.y,mat[14]-eye.z,0,
          mat[0],mat[2],mat[8],mat[10]],start+20);
        u.dealerCars?.value.forEach((v,i)=>v.toArray(data,start+28+4*i));
      } else if(u.dxOrigin) {
        const eye=draws.camera.position, pos=u.dxOrigin.value, i=Number(profile.at(-1));
        data.set([pos.x-eye.x,pos.y-eye.y,pos.z-eye.z,i],start);
        u.dxBasis.value.toArray(data,start+4);
        u.dxClock.value.toArray(data,start+6);
        u.indoorBounds.value.toArray(data,start+8);
        if(u.dxSource) {
          data.set(stage[i],start+12);
          for(let j=0;j<6;j++){
            u.dxSource.value[j].toArray(data,start+16+4*j);
            u.dxHit.value[j].toArray(data,start+40+4*j);
          }
        }
      } else if(u.clubTime) {
        u.clubTime.value.toArray(data,start);
        u.clubLeft.value.toArray(data,start+4);
        u.clubRight.value.toArray(data,start+8);
        u.indoorBounds.value.toArray(data,start+12);
      } else if(u.origin) {
        data.set(u.origin,start);
        data.set(u.basis,start+4);
      } else if(u.clock?.value?.isVector2) {
        u.clock.value.toArray(data,start);
        data[start+2]=+(u.desk || u.rear || false);
        if(u.left) {
          data[start+3]=u.i;
          data.set(u.left,start+4);
          data.set(u.right,start+8);
        }
      } else if(u.time || u.clock) data[start]=(u.time ?? u.clock).value;
    }
    draw.kind=VENUE;
    if(type===34) draw.poster=o.material.uniforms.poster.value;
    draw.layer=(u?.indoorAtlas ?? u?.mallLights ?? u?.mallPower)?.value;
    const out=draws.instances, cells=o.geometry.attributes.aCell;
    for(let i=0,k=draw.first*stride;i<draw.count;i++,k+=stride) {
      const dressed=out[k+27]===GARMENT;
      // peopleLive uses emissive RGB as the incoming wash on the gallery.
      out.fill(0,k+(type===23 ? 23 : 20),dressed ? k+23 : k+24);
      out[k+24]=type;
      out[k+25]=slot ?? 0;
      if(!dressed) out[k+27]=VENUE;
      if(type===34) {
        out[k+32]=1;
        out[k+38]=1;
      }
      if(cells) {
        out[k+20]=cells.getX(i);
        out[k+21]=cells.getY(i);
      }
    }
  }
}
