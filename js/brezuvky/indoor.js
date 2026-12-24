import { eat } from '../vitals.js';
import { studio } from './indoor/studio.js';
import { floorY } from './indoor/fittings.js';
import { reception } from './indoor/reception.js';
import { bars,poolClub } from './indoor/bars.js';
import { spa } from './indoor/wellness.js';
import { poolHall } from './indoor/gallery.js';
import { mainLevel } from './indoor/landing.js';
import { restaurant } from './indoor/restaurant.js';
import { desk,counter as restaurantBar,poolTable,attic } from './indoor/layout.js';
import { rooms } from './indoor/rooms.js';
import { people } from './indoor/people.js';

// Local metres from the courtyard sill. The real plot has two projecting
// wings beyond the 34 x 10.9 m main hall, both joined at z = -0.18.
export function makeIndoor({ THREE, group, width=34, depth=10.9, height=3.15 }) {
  const root=new THREE.Group();
  root.name='Moulin Rouge | Interiér';
  group.add(root);
  const k=studio(THREE,root);
  const rotor=reception(k);
  const billiards=bars(k);
  spa(k);
  const club=poolClub(k);
  poolHall(k,club);
  mainLevel(k,width,depth);
  restaurant(k);
  const roomsList=rooms(k);
  const cast=people(k);
  const {clock,solids}=k;
  let spinning=true,served=0,disposed=false;
  function drink() {
    if(served>0)return;
    return {name:'Dát si limonádu',use:()=>{eat(8);served=3;}};
  }
  function action({x,y=0,z}) {
    if(Math.abs(y-height)<.65) {
      if(x>desk.x-2.53 && x<desk.x+.96 && z<desk.z+2.54 && z>desk.z+.36)
        return {name:spinning?'Zastavit mlýn':'Roztočit mlýn',use:()=>{spinning=!spinning;}};
      if(x>restaurantBar.x-1.81 && x<restaurantBar.x && Math.abs(z-restaurantBar.z)<2.06)return drink();
      if(Math.abs(x-poolTable.x)<2.147 && Math.abs(z-poolTable.z)<1.583)
        return {name:'Rozehrát kulečník',use:billiards.play};
    }
    if(Math.abs(y-attic)<.65) {
      const room=roomsList.find(q=>Math.abs(q.x-x)<.86 && Math.abs(q.z-z)<.81);
      if(room)return {
        name:(k.lights[room.id]?'Zhasnout':'Rozsvítit')+
          (room.id<7?' v pokoji '+(101+room.id):' v apartmá A'+(room.id-6)),
        use:()=>{k.lights[room.id]=1-k.lights[room.id];}
      };
    }
    if(Math.abs(y)>.7)return;
    if(x>10 && x<12.67 && z> -6.887 && z< -5.051)
      return {name:clock.z?'Vypnout trysky':'Zapnout trysky vířivky',use:()=>{clock.z=1-clock.z;}};
    const counter=k.nightCounter;
    if(Math.abs(x-counter.x)<2.87 && z>counter.z+.13 && z<counter.z+1.87)return drink();
  }
  return {
    solids,floorY,
    prompt:p=>action(p)?.name??'',
    interact(p) {
      const a=action(p);
      if(!a)return false;
      a.use();
      return true;
    },
    update(dt,p,nightK=0) {
      if(disposed)return;
      clock.x=(clock.x+dt)%3600;
      clock.y=nightK;
      served=Math.max(0,served-dt);
      if(spinning)rotor.rotation.z+=dt*.32;
      billiards.step(dt);
      cast.step(clock.x,p);
    },
    dispose() {
      if(disposed)return;
      disposed=true;
      cast.dispose();
      k.dispose();
    }
  };
}
