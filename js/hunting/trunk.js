import { isLocked } from '../carlocks.js';
import { sfxOr } from '../audio.js';
import { sameLevel } from '../levelsep.js';
import { carShape, setCarLod } from '../vehicles.js';
import { strapCount } from '../stores/tie-downs.js';
import { ANIMALS } from '../wildlife/species.js';
import { openTrunkView } from './trunk-view.js';
import { createTrunkGear } from './trunk-gear.js';
import { luggageSpace, placement, pose, roofSpace, units, used } from './cargo-space.js';
import { secure, releaseKit } from './cargo-belts.js';
import { locate, stow, unload } from './trunk-cargo.js';

function parked(car, stops) {
  if (car.ai || car.proxy || car.securityCopy || car.seats?.[0] || car._driverIn || car.armourModel || car.sinking ||
      car.rescue || car.police || car.damage >= 1 || car._parkKick || !car.mesh?.visible ||
      !car.mesh.userData.carState?.body?.parent) return false;
  if (Math.abs(car.speed ?? 0) <= .15 && Math.abs(car._lat ?? 0) <= .15) return true;
  const stop = stops.get(car);
  return car.ctl === null && stop && stop.x === car.x && stop.z === car.z &&
    stop.heading === car.heading && stop.speed === car.speed && stop.lat === car._lat;
}

const roofItem=e=>e.space.zone==='roof';
const inside=(ctx,car)=>ctx.manifest(car).filter(e=>!roofItem(e));
const onTop=(ctx,car)=>ctx.manifest(car).find(roofItem);
const name=e=>ANIMALS[e.animal.species].name;
const needsGate=(ctx,car)=>car.kind==='ranger' && ctx.manifest(car).some(e=>e.overGate);

function tieAction(ctx,car,e,valid,remove) {
  const bag=ctx.world?.stores?.bag;
  if(e.bag) return {label:'Uvolnit popruhy · '+name(e),run() {
    if(!valid() || e.bag!==bag) return false;
    if(!releaseKit(e)) ctx.notify('V tašce není místo nebo nejde uložit. Popruhy zůstávají utažené.');
    else ctx.notify('Sada vrácena · náklad není zajištěný!');
    return true;
  }};
  return {label:'Upnout · nezajištěno!',alt:remove,run() {
    if(!valid() || e.bag) return false;
    // Pull a shifted stag back against the bulkhead before tensioning
    // the two fixed pairs of rings. Failed inventory writes undo the pull.
    const {x,z}=e;
    if(e.overGate) {
      e.x=0;
      e.z=e.space.front+e.d/2;
      locate(e);
    }
    if(!secure(e,car,bag)) {
      if(e.overGate) {e.x=x;e.z=z;locate(e);}
      ctx.notify('Chybí sada nebo nejde uložit. Náklad není zajištěný!');
    } else ctx.notify('Náklad zajištěn · v tašce '+strapCount(bag));
    return true;
  }};
}

// The rear handles the boot or tailgate. Stand next to the back door to
// reach the roof. Leave both front doors available for normal boarding.
function nearby(ctx,stops) {
  if(!ctx.ready()) return null;
  const {player}=ctx;
  let best=null, nearest=1.65**2;
  for(const car of ctx.cars) {
    const dx=player.pos.x-car.x,dz=player.pos.z-car.z;
    if(dx*dx+dz*dz>21 || !sameLevel(player.y,car.y) || Math.abs(player.y-car.y)>.82 ||
       !parked(car,stops) || car.kind==='roadster') continue;
    const c=Math.cos(car.heading),s=Math.sin(car.heading);
    const across=dx*c-dz*s, back=dx*s+dz*c;
    const edge=Math.abs(across)-car.wid*.5;
    let side=0, distance;
    if(Math.abs(across)<=car.wid*.55 && back>=car.len*.5-.3) {
      const shape=carShape(car.kind);
      if(!shape?.S.green || (shape.K.green.capEnd && car.kind!=='van')) continue;
      const gap=back-shape.S.z1;
      if(gap<-.12) continue;
      distance=across**2+gap**2;
    } else {
      if(edge<-.05 || edge>.98 || back<.23 || back>1.45 ||
         (!ctx.held && !onTop(ctx,car)) || !roofSpace(car)) continue;
      side=Math.sign(across);
      distance=edge**2+(back-.75)**2;
    }
    if(distance<nearest) {
      nearest=distance;
      best={car,side,across};
    }
  }
  return best;
}

// Walking across the bumper changes the selected item. Reserve the middle
// for a found kit, so even a failed pickup never blocks an animal.
function selection(list,across,gear) {
  if(!list.length || (gear && Math.abs(across)<.22)) return null;
  const t=gear ? Math.sign(across)*(Math.abs(across)-.22)/.57 : across/.81;
  const index=Math.min(list.length-1,Math.max(0,Math.floor((t+1)*list.length/2)));
  list.sort((a,b)=>a.x-b.x || a.z-b.z);
  return {entry:list[index],index};
}

export function createHuntTrunk() {
  const active=new Map(), motions=new Map(), stops=new WeakMap(), gear=createTrunkGear();
  let disposed=false;
  const open=car=>active.get(car)?.k===1;
  const moving=(car,e)=>motions.get(car)?.entry===e;
  const unloading=(car,e)=>moving(car,e) && motions.get(car).out;

  function finish(car,state) {
    gear.remove(car);
    state.view.dispose();
    active.delete(car);
  }

  // A mapped pickup may be streamed out with a load still in place.
  function restoreGate(car,entry) {
    if(!entry.overGate) return;
    const old=active.get(car);
    if(old) finish(car,old);
    const view=openTrunkView(car);
    setCarLod(car.mesh,false);
    view.move(1);
    active.set(car,{open:true,k:1,view,mesh:car.mesh,space:entry.space});
  }

  function update(ctx) {
    const exit=ctx.player.exiting?.veh;
    if(ctx.game?.car) stops.delete(ctx.game.car);
    if(exit?.ctl===null && !stops.has(exit)) {
      const {x,z,heading,speed,_lat:lat}=exit;
      stops.set(exit,{x,z,heading,speed,lat});
    }
    for(const [car,m] of motions) {
      const {entry,side}=m;
      if(!ctx.cars.includes(car) || car.mesh!==m.mesh || !ctx.manifest(car).includes(entry)) {
        motions.delete(car);
        continue;
      }
      if(m.out) {
        const at=nearby(ctx,stops);
        if(ctx.held || at?.car!==car || at.side!==side || isLocked(car) ||
           (!side && !active.get(car)?.open)) m.out=false;
      }
      m.t=Math.min(1,Math.max(0,m.t+ctx.dt*(m.out ? -1/.64 : 1/.72)));
      m.move(m.t,m.out ? ctx.player : null);
      if(m.out && !m.t) {
        if(!unload(ctx,car,entry)) m.move(1);
      } else if(m.t<1 || m.out) continue;
      else if(entry.overGate) ctx.notify('Čelo zůstane sklopené. Před jízdou upni jelena popruhy.');
      else if(side) ctx.notify('Nezajištěný náklad! U zadních dveří utáhni popruhy.');
      motions.delete(car);
    }
    for(const [car,state] of active) {
      if(!ctx.cars.includes(car) || car.mesh!==state.mesh) {
        finish(car,state);
        continue;
      }
      const {x,z}=ctx.player.pos;
      if(needsGate(ctx,car)) {
        gear.remove(car);
        continue;
      }
      if(!parked(car,stops) || ctx.game?.car===car || ctx.player?.boarding?.veh===car ||
         (x-car.x)**2+(z-car.z)**2>24**2 || isLocked(car)) state.open=false;
      gear.update(ctx,car,state.view,state.open);
      if(motions.has(car)) continue;
      state.k=state.open ? Math.min(1,state.k+ctx.dt/.82) : Math.max(0,state.k-ctx.dt/.64);
      state.view.move(state.k);
      if(!state.k && !state.open) {
        if(car.kind!=='ranger') for(const e of inside(ctx,car)) e.animal.root.visible=false;
        if((x-car.x)**2+(z-car.z)**2<36) sfxOr('car_door_slam','door_close',.64,.86);
        finish(car,state);
      }
    }
  }

  function offer(ctx) {
    if(disposed) return null;
    const at=nearby(ctx,stops);
    if(!at) return null;
    const {car,side,across}=at, state=active.get(car), held=ctx.held;
    const bag=ctx.world?.stores?.bag, key=bag?.key, store=bag?.store;
    const here=()=>{
      const now=nearby(ctx,stops);
      return !disposed && now?.car===car && now.side===side && active.get(car)===state &&
        ctx.held===held && ctx.world?.stores?.bag===bag && bag?.key===key && bag?.store===store;
    };
    const ready=()=>here() && !motions.has(car) && !isLocked(car) &&
      (side!==0 || (state?.open && state.k===1));
    const message=(label,info,alt)=>({label,alt,run() {
      if(!here()) return false;
      ctx.notify(info);
      return true;
    }});
    const bed=car.kind==='ranger';
    if(!side && !state) return {
      label:car._lockTried && isLocked(car) ? 'Kufr je zamčený' : bed?'Otevřít čelo korby':'Otevřít kufr',
      run() {
        if(!here() || motions.has(car)) return false;
        if(isLocked(car)) {
          car._lockTried=true;
          sfxOr('car_door_locked','door_open',.55);
          ctx.notify('Vůz je zamčený.');
          return true;
        }
        const view=openTrunkView(car);
        active.set(car,{open:true,k:0,view,mesh:car.mesh,space:luggageSpace(car.kind,view.spec)});
        for(const e of inside(ctx,car)) e.animal.root.visible=true;
        sfxOr('car_door_open','door_open',.57,.89);
        return true;
      },
    };
    if(!side && (!state.open || state.k<1)) return {
      label:state.open?'Otevírání':'Zavírání',run:here,
    };
    const close=!side && !needsGate(ctx,car) ? {
      label:bed?'Zavřít čelo korby':'Zavřít kufr',
      run() {
        if(!here() || !state.open || needsGate(ctx,car)) return false;
        state.open=false;
        return true;
      },
    } : undefined;
    if(isLocked(car)) return message('Vůz je zamčený','Nejdřív odemkni vůz.',close);
    if(motions.has(car)) return {label:motions.get(car).out?'Vykládání úlovku':'Ukládání úlovku',run:here,alt:close};
    const roof=onTop(ctx,car);
    const list=inside(ctx,car);
    const start=(entry,out)=>{
      const shoulder=out ? null : pose(entry.animal);
      if(!out && !ctx.transfer(car,held,null,entry)) return false;
      const move=stow(car,entry,shoulder,side);
      motions.set(car,{entry,side,mesh:car.mesh,out,t:out?1:0,move});
      ctx.reach(car,entry,out,car.heading+side*Math.PI/2);
      return true;
    };
    if(side) {
      if(held) {
        if(roof) return message('Střecha je obsazená','Použij kufr nebo větší vůz.');
        const plan=()=>placement(held,roofSpace(car),[]);
        if(!plan()) return message('Na střechu se nevejde','Zkus větší vůz nebo dodávku.');
        if(!strapCount(bag)) return message('Chybí upínací sada','Hledej v kufru nebo kup popruhy na benzínce či v hobby marketu.');
        return {label:'Položit na střechu',run() {
          if(!ready() || onTop(ctx,car) || !strapCount(bag)) return false;
          const e=plan();
          return !!e && start(e,false);
        }};
      }
      if(!roof) return null;
      const valid=()=>ready() && onTop(ctx,car)===roof;
      return tieAction(ctx,car,roof,valid,
        {label:'Sundat ze střechy',run:()=>valid() && !roof.bag && start(roof,true)});
    }

    const {space}=state, capacity=used(list)+'/'+space.capacity;
    if(held) {
      const plan=placement(held,space,list);
      if(!plan) {
        const option=!roof && placement(held,roofSpace(car),[]);
        return option ? message('Nevejde se · střecha z boku',
          'Přistup k zadním bočním dveřím s upínací sadou nebo zkus dodávku.',close)
          : message('Nevejde se · '+capacity,'Zkus větší vůz nebo uvolni místo.',close);
      }
      if(plan.overGate && !strapCount(bag)) return message('Chybí upínací sada',
        'Odlož jelena stranou a vezmi popruhy z auta, benzínky nebo hobby marketu.',close);
      return {label:'Naložit úlovek · '+capacity+' (+'+units(held)+')',alt:close,
        note:plan.overGate?'Čelo zůstane dole. Po naložení upni jelena.':'',run() {
        if(!ready()) return false;
        const entry=placement(held,space,inside(ctx,car));
        return !!entry && (!entry.overGate || strapCount(bag)>0) && start(entry,false);
      }};
    }
    const longLoad=list.find(e=>e.overGate);
    if(longLoad) {
      const valid=()=>ready() && ctx.manifest(car).includes(longLoad);
      return tieAction(ctx,car,longLoad,valid,
        {label:'Vyložit úlovek',run:()=>valid() && !longLoad.bag && start(longLoad,true)});
    }
    const kit=gear.offer(ctx,car,ready);
    const selected=selection(list,across,kit);
    if(!selected) return kit ? {...kit,alt:close,note:list.length?'Pro vyložení stoupni ke kraji kufru.':''} : close;
    const {entry,index}=selected;
    const which=list.length>1 ? (index+1)+'. ' : '';
    return {label:'Vyložit úlovek · '+which+name(entry)+' · '+capacity,alt:close,
      note:list.length>1?'Kus vybereš pohybem podél nárazníku.':kit?'Uprostřed najdeš popruhy.':'',
      run() {
        if(!ready()) return false;
        const current=selection(inside(ctx,car),nearby(ctx,stops).across,gear.offer(ctx,car,ready));
        return current?.entry===entry && start(entry,true);
      }};
  }

  function dispose() {
    disposed=true;
    motions.clear();
    for(const [car,state] of active) finish(car,state);
    gear.dispose();
  }
  return {update,offer,dispose,open,moving,unloading,restoreGate};
}
