import { island } from '../plan.js';
import { tenants } from './catalog.js';
import { studio } from './fixtures.js';
import { frontRoom } from './front.js';
import { pharmacy } from './pharmacy.js';
import { supermarket } from './market.js';
import { cafe,restaurant,bakery } from './dining.js';
import { islandShop } from './islands.js';
import { technology } from './technology.js';
import { merchandise } from './merchandise.js';
import { office,personal,venue,playroom } from './services.js';

const groups={
  market:supermarket,tech:technology,cafe,food:restaurant,sushi:restaurant,bakery,
  bank:office,salon:personal,glass:personal,gym:venue,cinema:venue,hall:venue,wash:venue,
};

export function retail(k,t,detail){
  if(!tenants[t.id])return false;
  const g=studio(k,t,detail);
  if(g.fit==='pharmacy')pharmacy(g);
  else if(island(t)){
    if(t.kind==='play')islandShop(g);
    else g.part('island',()=>islandShop(g),'shelf');
  }
  else{
    frontRoom(g);
    const decorate=g.fit==='playroom'?playroom:groups[t.kind]??merchandise;
    decorate(g);
  }
  return true;
}
