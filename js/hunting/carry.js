import { Vector3 } from 'three';
import { hullContains } from '../carhull.js';
import { clearGround } from '../wildlife/habitat.js';
import { ANIMALS } from '../wildlife/species.js';
import { carryMotion, fold, layDown, restPoint, smallGame } from './carry-pose.js';

const point=new Vector3();
const {abs,cos,sin,hypot}=Math;

function dropSite(ctx,a) {
  const {world,player,cars}=ctx, {heading:h,pos}=player;
  const def=ANIMALS[a.species], pad=def.width*a.scale*.48;
  // The roll offsets the rib cage forward of the wildlife root.
  const step=.56-def.shoulder*a.scale*.186;
  const x=pos.x-sin(h)*step, z=pos.z-cos(h)*step;
  const y=world.surfaceY(x,z,player.y).y;
  if(abs(y-player.y)>.25) return null;
  for(const t of [-.54,0,.39]) {
    const d=def.length*a.scale*t, px=x+cos(h)*d,pz=z-sin(h)*d;
    if(!clearGround(world,px,pz,y,pad) || abs(world.surfaceY(px,pz,y).y-y)>.28 ||
      cars.some(c=>abs(c.y-y)<1.6 && hullContains(c,px,pz,pad))) return null;
  }
  return {x,y,z,heading:h+Math.PI*.5};
}

// One owner per actual wildlife actor. Neither the timed herd cleanup nor
// a door animation owns the skeleton once the hunter has picked it up.
export function createHunting({world,scene,player,game,wallet,notify,stow,trunk,sale,visit}) {
  const herd=world.wildlife, loads=new Map(), ground=new Set(), streamed=new Map();
  let held=null, action=null, motion=null, receiving=null, selling=false, disposed=false, delay=0;
  let turn=null, pass=null;
  const cargo=car=>loads.get(car)??null;
  const ctx={world,scene,player,game,wallet,notify,dt:0,cars:[],cargo,transfer,sell,
    get held(){return held;},get pickupVisit(){return visit?.();}};
  const busy=()=>disposed || selling || action!==null;
  const walking=()=>!game.car && !game.heli && !game.jet && !player.inCar && !player.bike &&
    !player.boarding && !player.exiting && !player.ragdoll && player.held==null && !player.vault;
  function take(a) {
    pass=null;
    stow();
    held=a;
    if(a.root.parent!==scene) scene.add(a.root);
    a.root.visible=true;
    fold(a);
    motion=carryMotion(player,a);
    player.huntLoad=motion.control;
  }
  function free() {
    motion?.reset();
    player.huntLoad=motion=action=held=receiving=null;
    delay=.28;
  }
  function putDown(a,site) {
    Object.assign(a,site,{age:0});
    layDown(a,scene);
    ground.add(a);
  }
  function transfer(car,hand,load) {
    if(busy() || !walking() || !car || !ctx.cars.includes(car) ||
       hand!==held || load!==cargo(car) || !!hand===!!load) return false;
    if(hand) {
      loads.set(car,hand);
      pass={car,a:hand,motion,t:0,out:false};
      free();
      fold(hand);
      hand.root.visible=false;
    } else {
      // The hatch animation has brought the very same rib cage to the
      // player. Absorb the last few centimetres as the hands close.
      receiving={center:load.root.children[0].getWorldPosition(new Vector3()),t:0};
      take(load);
      loads.delete(car);
      delay=.35;
    }
    return true;
  }
  function sell(expected,credit) {
    if(busy() || !walking() || !expected || expected!==held || typeof credit!=='function') return false;
    selling=true;
    try {
      if(credit()!==true) return false;
    } catch { return false; }
    finally { selling=false; }
    free();
    herd.release(expected);
    return true;
  }

  function nearest() {
    let candidate=null, distance=1.75;
    function inspect(a) {
      if(!a.dead || !a.rest || a.remoteKill || abs(a.y-player.y)>.35) return;
      const p=restPoint(a,point), d=hypot(p.x-player.pos.x,p.z-player.pos.z);
      if(d<distance) {distance=d; candidate=a;}
    }
    herd.live.forEach(inspect);
    ground.forEach(inspect);
    return candidate;
  }
  function pick(a) {
    if(held || busy() || !walking() || !player.grounded || nearest()!==a) return false;
    if(!ground.delete(a) && !herd.claim(a)) return false;
    take(a);
    action={approach:true,elapsed:0,t:0};
    player.huntLoad.plant=true;
    return true;
  }
  function lower(a) {
    if(busy() || !walking() || !player.grounded || held!==a) return false;
    const site=dropSite(ctx,a);
    if(!site) {notify('Na odložení úlovku potřebuješ volné místo.');return true;}
    action={site,t:1};
    player.huntLoad.plant=true;
    return true;
  }
  // The trunk decides eligibility and ownership. Aim the pose at the nearest
  // rear edge only after it accepts an action, never just for walking past.
  function useBoot(boot) {
    if(!boot.run()) return false;
    turn=null;
    let distance=2;
    for(const car of ctx.cars) {
      const {x,z,heading:h,len}=car;
      const dx=player.pos.x-x,dz=player.pos.z-z;
      const d=hypot(dx-sin(h)*len*.5,dz-cos(h)*len*.5);
      if(d<distance && abs(player.y-car.y)<1.5) {
        distance=d;
        turn={car,yaw:Math.atan2(dx,dz)};
      }
    }
    const car=turn?.car, a=cargo(car);
    if(boot.alt && !held && !pass && a?.root.visible) {
      stow();
      pass={car,a,motion:carryMotion(player,a),t:1,out:true};
    }
    return true;
  }
  function handoff(dt,interrupted) {
    if(interrupted || !walking() || player.speed>.35 || !player.grounded) {
      turn=pass=null;
      return;
    }
    if(turn) {
      const angle=turn.yaw-player.heading;
      const delta=Math.atan2(sin(angle),cos(angle));
      player.heading+=Math.max(-dt*6,Math.min(dt*6,delta));
      player.mesh.rotation.y=player.heading;
      if(abs(delta)<.01) turn=null;
    }
    if(!pass) return;
    if(held || cargo(pass.car)!==pass.a || !pass.a.root.visible || pass.motion.cit!==player._cit) {
      pass=null;
      return;
    }
    pass.t+=dt*(pass.out ? -1/.64 : 1/.72);
    if(pass.t<=0 || pass.t>=1) pass=null;
    else pass.motion.reach(pass.t);
  }
  function closeBoot(alt) {
    if(!alt.run()) return false;
    if(pass) pass.out=false;
    return true;
  }
  function offer() {
    if(busy() || !walking() || !player.grounded) return null;
    const shop=sale.offer(ctx);
    if(shop || ctx.pickupVisit) return shop;
    const boot=trunk.offer(ctx);
    if(boot) return {...boot,run:()=>useBoot(boot),
      alt:boot.alt && {...boot.alt,run:()=>closeBoot(boot.alt)}};
    const a=held??nearest();
    if(!a) return null;
    const verb=held?'Odložit':smallGame(a)?'Vzít do rukou':'Vzít na ramena';
    return {label:verb+' · '+ANIMALS[a.species].name,run:held?()=>lower(a):()=>pick(a)};
  }

  // Pull the last half-step through Player.update, never through an obstacle.
  function approach(dt) {
    const c=player.huntLoad, p=restPoint(held,point);
    const dx=p.x-player.pos.x, dz=p.z-player.pos.z, d=hypot(dx,dz);
    const angle=d<.02 ? player.heading : Math.atan2(-dx,-dz);
    const diff=Math.atan2(sin(angle-player.heading),cos(angle-player.heading));
    const delta=Math.max(-dt*7,Math.min(dt*7,diff));
    player.heading+=delta;
    player.mesh.rotation.y=player.heading;
    action.elapsed+=dt;
    const step=Math.min(1,Math.max(0,(d-.52)*7))/Math.max(.01,d);
    c.dx=dx*step; c.dz=dz*step;
    if(d<=.57 && abs(diff)<.08) {
      c.dx=c.dz=0;
      action.approach=false;
    } else if(action.elapsed>1.8) {
      putDown(held,held);
      free();
      notify('Přistup k úlovku z jiné strany.');
    }
  }
  function animate(dt,interrupted) {
    if(!held) return;
    if(interrupted || !walking() || (action && !player.grounded)) {
      if(action && !action.site && action.t<.35) putDown(held,held);
      else {
        const {x,z}=player.pos;
        putDown(held,{x,z,y:world.surfaceY(x,z,player.y).y,heading:player.heading});
      }
      free();
      return;
    }
    if(action?.approach) { approach(dt);return; }
    if(!action) {
      if(motion.cit!==player._cit) take(held);
      if(receiving) receiving.t=Math.min(1,receiving.t+dt/.31);
      motion.pose(dt,1,receiving);
      if(receiving?.t===1) receiving=null;
      return;
    }
    const drop=action.site;
    if(drop) Object.assign(held,drop);
    const seconds=smallGame(held) ? 1.18 : held.species==='bear'||held.species==='stag' ? 2.12 : 1.78;
    action.t=Math.max(0,Math.min(1,action.t+dt*(drop?-1.18:1)/seconds));
    motion.pose(dt,action.t);
    if(drop && !action.t) {
      putDown(held,drop);
      free();
    } else if(!drop && action.t===1) {
      player.huntLoad.plant=false;
      action=null;
      delay=.22;
    }
  }

  function reconcile(cars) {
    // Mapped kerb and lot stalls recreate the car object from a stable id.
    // Keep only the animal while its tile is absent, never the old vehicle.
    for(const [car,a] of loads) {
      if(cars.includes(car) || car.sinking) continue;
      loads.delete(car);
      a.root.removeFromParent();
      if(/^[kl]:/.test(car.cid)) streamed.set(car.cid,a);
      else putDown(a,{x:car.x,y:car.y,z:car.z,heading:car.heading});
    }
    if(streamed.size) for(const car of cars) {
      const a=streamed.get(car.cid);
      if(a && !car.proxy && !car.ai && !loads.has(car)) {
        loads.set(car,a);
        streamed.delete(car.cid);
      }
    }
  }
  function update(dt,cars,interrupted=false) {
    if(disposed) return;
    ctx.dt=dt;
    ctx.cars=cars;
    delay=Math.max(0,delay-dt);
    reconcile(cars);
    trunk.update(ctx);
    sale.update(ctx);
    if(turn || pass) handoff(dt,interrupted);
    for(const a of ground) {
      const close=hypot(a.x-player.pos.x,a.z-player.pos.z)<95;
      a.root.visible=close;
      if(close && (a.age+=dt)>180) {
        ground.delete(a);
        herd.release(a);
      }
    }
    animate(dt,interrupted);
  }
  function dispose() {
    if(disposed) return;
    disposed=true;
    pass=turn=null;
    trunk.dispose();
    sale.dispose();
    if(held) herd.release(held);
    for(const list of [ground,loads,streamed]) {
      for(const a of list.values()) herd.release(a);
      list.clear();
    }
    free();
  }
  return {update,offer,dispose,cargo,get held(){return held;},
    get handsBusy(){return !!(held || pass);},
    get blocked(){return busy() || delay>0;},resetPose(){(motion??pass?.motion)?.reset();}};
}
