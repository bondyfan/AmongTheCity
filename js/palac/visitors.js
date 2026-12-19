import { makeCitizen } from '../citizen.js';
import { PLAYER_SCALE } from '../config.js';
import { archetypeAt } from '../people.js';
import { BASE,H,worldAt,walks } from './plan.js';

export class Visitors {
  people=new Map();
  elapsed=0;
  step(dt,scene,u,v,n,quality) {
    this.elapsed+=dt;
    let made=false;
    for(let i=0;i<walks.length;i++){
      const [level,x,z,a,b]=walks[i],len=Math.hypot(a-x,b-z),speed=.84+(i%5)*.084;
      const t=(this.elapsed*speed/len+i*.733)%2,f=t>1?2-t:t;
      const X=x+(a-x)*f,Z=z+(b-z)*f,dist=Math.hypot(u-X,v-Z);
      let c=this.people.get(i);
      if(dist>(quality?55:29)||Math.abs(n-level)>1.18){
        if(c)c.group.visible=false;
        continue;
      }
      if(!c){
        if(made)continue;
        c=makeCitizen({seed:41003+i*7213,archetype:archetypeAt((i*.382+.13)%1).key});
        c.group.scale.setScalar(PLAYER_SCALE);
        scene.add(c.group);
        this.people.set(i,c);
        made=true;
      }
      const p=worldAt(X,Z),end=worldAt(t>1?x:a,t>1?z:b);
      c.group.visible=true;
      c.group.position.set(p.x,BASE+level*H+.018,p.z);
      c.group.rotation.y=Math.atan2(p.x-end.x,p.z-end.z);
      c.walk(this.elapsed*speed*1.6,.68,0,speed);
    }
  }
  dispose(){for(const c of this.people.values())c.dispose();this.people.clear();}
}
