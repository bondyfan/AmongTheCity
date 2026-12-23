import * as T from 'three';
import { chainOfName, STORES } from '../chains.js';
import { makeSite } from '../site.js';
import { roomOf } from '../layout.js';
import { storeLighting } from '../lighting.js';
import { ceilAt, shopExposure, storeGroup } from '../shellfx.js';

// The city owns the facade, door, floor and damage of tall restaurant buildings.
// Never claim the whole block for a point of sale in flats, stations or malls.
export function embeddedSite(f,plan) {
  if(!STORES.on || plan.use!=='restaurant' || !plan.entrance || plan.sH<3 ||
    !['fast_food','restaurant'].includes(f.u) || !plan.floors[0]?.rooms.some(r=>r.kind==='diner'))return null;
  const chain=chainOfName(f.n);
  if(chain?.id!=='mcdonalds')return null;
  const arch={...chain.arch,ceil:Math.min(plan.sH-.36,3.8)};
  const tenant={...chain,arch,eat:{...chain.eat,drive:false}};
  const site={...makeSite(f,tenant,plan.entrance.i),floor:0,holes:f.i};
  const {W,D}=roomOf(site);
  return W>=4 && D>=5.6?site:null;
}

export function embeddedRoom(model) {
  const {f,plan,bb}=model,site=model.restaurantSite,chain=site.chain;
  const base=plan.floors[0].y-.015;
  const group=storeGroup(site,base),height=ceilAt(site,0);
  const lighting=storeLighting(site,height,shopExposure);
  const {W,D,r}=roomOf(site);
  const surfaces=[];
  // The host can have the height of a whole house. Hang the ceiling over
  // the restaurant only, using the very same coordinates as the fixtures.
  for(const [mat,y,angle] of [[lighting.mats.ceilMat,height,1],[lighting.mats.floorMat,.03,-1]]){
    const geo=new T.PlaneGeometry(W,D).rotateX(angle*Math.PI/2).translate((r.u0+r.u1)/2,y,(r.v0+r.v1)/2);
    group.add(new T.Mesh(geo,mat));
    surfaces.push(geo);
  }
  model.group.add(group);
  const fx={group,lighting,dispose(){
    group.removeFromParent();
    for(const g of surfaces)g.dispose();
    lighting.dispose();
  }};
  return {f,chain,site,bb,base,group,fx,store:true,embedded:model,key:site.key,
    doorX:plan.entrance.x,doorZ:plan.entrance.z,doorK:1,dist:0,full:null,pieces:[],
    tracePieces(o,d,max,test) {for(const box of this.full?.fit.shotBoxes??[])test(box);}
  };
}
