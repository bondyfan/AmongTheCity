import { mallard } from './mallard.js';
import { poolFrog } from './frog.js';
import { ripples } from './ripples.js';
import { distance, survey } from './sites.js';
import { advance, paddle, hop } from './motion.js';

const budgets={low:[15,1,1],medium:[19,2,1],high:[25,2,2],ultra:[30,3,2]};

export class MarshAnimals {
  constructor(layer) {
    this.layer=layer;
    this.actors=[];
    this.time=0;
  }

  *prepare(radius,limit,birds) {
    const sites=yield* survey(this.layer,this.origin,radius,limit,this.sites);
    // Spread first-use skin and texture construction over several frames.
    for(let index=0;index<2+sites.frogs.length;index++) {
      if(this.actors[index] || (index<2 && (!sites.pond || index>=birds))) continue;
      yield;
      const a=index<2?mallard(index===0):poolFrog();
      a.mesh.visible=false;
      a.contact=ripples(index>=2);
      this.actors[index]=a;
      this.layer.scene.add(a.mesh,a.contact);
    }
    return sites;
  }

  update(eye,climate,night,dt,player) {
    const layer=this.layer,{marsh,preset}=layer;
    if(!marsh?.cells.size || climate.bare || climate.snow>.1 || climate.flakes>.1 || layer.season==='winter') {
      if(this.origin) this.dispose();
      return;
    }
    const [radius,limit,birds]=budgets[preset]??budgets.medium;
    const moved=this.origin?distance(this.origin,eye):Infinity;
    if(this.origin && moved>radius) this.dispose();
    if(!this.job && (moved>4 || this.revision!==marsh.revision || this.shown!==layer.shown ||
        preset!==this.preset || this.cuts!==layer.world.treeCuts)) {
      this.origin={x:eye.x,z:eye.z};
      this.revision=marsh.revision;
      this.shown=layer.shown;
      this.cuts=layer.world.treeCuts;
      this.preset=preset;
      this.job=this.prepare(radius,limit,birds);
    }
    if(this.job) {
      const end=performance.now()+.36;
      do {
        const step=this.job.next();
        if(step.done) {
          this.sites=step.value;
          // A disappearing route can change the order of the surviving
          // frogs. Move their animation state along with the site.
          for(let i=0;i<this.sites.frogs.length;i++) {
            const j=this.actors.findIndex(a=>a?.site===this.sites.frogs[i]);
            if(j>i+2) [this.actors[i+2],this.actors[j]]=[this.actors[j],this.actors[i+2]];
          }
          this.job=null;
          break;
        }
      } while(performance.now()<end);
    }
    if(!this.sites) return;
    dt=Math.min(.09,dt);
    this.time+=dt;
    const {pond,frogs}=this.sites;
    for(const a of this.actors) if(a) a.mesh.visible=a.contact.visible=false;
    if(pond && distance(pond,eye)<radius+4) {
      const pace=(1-.74*night)*(1-.18*climate.rain);
      advance(pond,this.time,dt,pace,player,birds);
      for(let i=0;i<birds;i++) if(this.actors[i])
        paddle(this.actors[i],marsh,pond,this.time,dt,player,i===1,eye);
    }
    const activity=(.88+.4*night+.27*climate.rain)*(1-.42*climate.autumn);
    for(let i=0;i<Math.min(limit,frogs.length);i++) {
      const site=frogs[i];
      if(distance(site,eye)>radius*.48+3 || !marsh.at(site.x,site.z)) continue;
      hop(this.actors[i+2],marsh,site,this.time,dt,activity,player);
    }
  }

  dispose() {
    for(const a of this.actors) if(a) {
      for(const m of [a.mesh,a.contact]) {
        m.removeFromParent();
        m.skeleton?.dispose();
        m.geometry.dispose();
        m.material.map?.dispose();
        m.material.dispose();
      }
    }
    this.actors.length=0;
    this.origin=this.job=this.shown=this.sites=undefined;
  }
}
