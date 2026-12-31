import { audioGraph, handCue, sfxAt, speakAt, warmSounds } from '../audio.js';
import { regionId } from '../regions.js';
import { HALL, FRONT, atDesk, inLobby, hallCollide, hallSolid, hallFloor, hallPaving } from './hall-site.js';
import { buildHall } from './hall-mesh.js';
import { ticketPanel } from './hall-ui.js';
import { MODES, Tickets } from './hall-tickets.js';
import { createMatch } from './match.js';

import { getSettings } from '../settings.js';
import { greeter, greeting } from './hall-greeting.js';

export { HALL };

function scanner(dream=false) {
  const graph=audioGraph();
  if (!graph) return;
  const {ctx,master}=graph;
  const notes=dream ? [153,230,307] : [920,1378];
  for (const [i,hz] of notes.entries()) {
    const tone=ctx.createOscillator(), gain=ctx.createGain(), start=ctx.currentTime+i*.085;
    tone.frequency.setValueAtTime(hz,start);
    if (dream) tone.frequency.exponentialRampToValueAtTime(hz*2.7,start+1.6);
    gain.gain.setValueAtTime(.0001,start);
    gain.gain.exponentialRampToValueAtTime(.039,start+(dream ? .64 : .005));
    gain.gain.exponentialRampToValueAtTime(.0001,start+(dream ? 2.4 : .19));
    tone.connect(gain).connect(master);
    tone.start(start);
    tone.stop(start+(dream ? 2.42 : .2));
    tone.onended=()=>{ tone.disconnect(); gain.disconnect(); };
  }
}

export function createHall({scene,world,player,getNet,input,walking,blocked}) {
  const enabled=regionId()==='cz';
  let front,tickets,ui,match,stopDream,opening=0,gate=0,passing=false,insideGate=false;
  let message='',messageTime=0,warmed=false,nextRefresh=0;
  const greet=greeter(speakAt);
  const idle={active:false},notice=text=>{message=text;messageTime=3.5;};
  const inside=()=>inLobby(player.pos,player.y);
  const behind=()=>player.pos.z<HALL.z+130;
  function reset() {
    input.cancelCombat();
    stopDream?.();
    stopDream=null;
  }
  function release() {
    tickets?.cancel();
    match?.dispose();
    ui?.panel.close();
    ui?.panel.root.remove();
    reset();
    ui=tickets=match=null;
  }
  function ensureLobby() {
    const net=getNet();
    if(ui && tickets.net===net)return;
    if(ui)release();
    match=net?createMatch({net,onExit(text,failed){
      tickets.finish(failed);
      reset();
      notice(text || 'Výbava vrácena. Vítej zpět v hale.');
    }}):null;
    tickets=new Tickets({
      net,player,
      onPrepare:(session,loading)=>match?.prepare(session,loading),
      onDream(){
        input.keys?.clear();
        player.speed=0;
        stopDream=handCue('anti_dream',.78,1,()=>scanner(true));
      },
      onEnter(session){
        if(!match?.enter(session))return false;
        reset();
        return true;
      },
      onCancel(reason){
        match?.cancelPreparation();
        reset();
        if(reason)notice(reason);
      },
    });
    ui=ticketPanel(tickets,{onClose:()=>input.cancelCombat(),onBuy:()=>{
      handCue('anti_ticket',.76,1,scanner);
      messageTime=0;
    }});
  }
  function escape(e) {
    if(e.key!=='Escape' || !tickets?.paid || e.repeat || document.body.dataset.panelOpen || blocked())return;
    e.stopImmediatePropagation();
    tickets.cancel('Vstupenka zrušena.');
  }
  const leave=()=>tickets?.cancel();
  if(enabled){
    window.addEventListener('keydown',escape,true);
    window.addEventListener('pagehide',leave,true);
  }
  function doorNear(p,y=p.y) {
    return Math.abs(p.x-HALL.x)<4.4 && Math.abs(p.z-HALL.z-FRONT)<5 && Math.abs(y-HALL.y)<2.5;
  }
  function slide(value,opening,dt) {
    return Math.min(1,Math.max(0,value+(opening?1:-1)*dt*2.5));
  }
  return {
    get match(){return match || idle;},
    get inside(){return enabled && inside();},
    get open(){return !!(ui?.panel.isOpen || match?.active || tickets?.phase==='dream');},
    get hint(){
      if(!enabled || this.open)return;
      if(messageTime>0)return message;
      if(tickets?.paid) {
        const {desk,station,phase,drawer,machine,map,mode}=tickets;
        if(phase==='paid')return desk!==machine?'Vyzvedni kapsli u své pokladny '+(machine<0?'vlevo':'vpravo')
          : drawer<1?'Zásuvka se otevírá…':'<kbd>E</kbd> Vzít kapsli ze zásuvky';
        const title=map.number+' '+map.name+' · '+MODES[mode].name;
        if(tickets.used) {
          const ids=tickets.group();
          if(phase==='forming'){
            const {players,progress}=tickets.party;
            const slowest=Math.min(...players.map(uid=>progress.get(uid)??0));
            const status=tickets.party.prepared?'Čekáme na spoluhráče':'Připravujeme arénu';
            return status+' · '+slowest+' % · Zůstaň na místě';
          }
          return !ids.includes(tickets.net.uid)?'Skupina je plná. Počkej na další.'
            : title+' · Připraveno '+ids.length+'/8 · Zůstaň na místě';
        }
        if(!behind())return 'Kapsle v ruce · Projdi do čekárny · <kbd>Esc</kbd> Vrátit lístek';
        if(station==null)return title+' · Dojdi k volné stanici';
        if(tickets.occupied(station))return 'Obsazeno · Přejdi ke stanici s tyrkysovým světlem';
        if(!tickets.companion)return title+' · Počkej na spoluhráče s kapslí';
        return '<kbd>E</kbd> Použít kapsli · '+title;
      }
      if(atDesk(player.pos,player.y))return '<kbd>E</kbd> Anti Strike · Vstupenky';
      if(inside() && behind())return 'Východ za tebou · Pro další zápas si vyzvedni novou kapsli';
      if(inside() || doorNear(player.pos,player.y))return 'Anti Strike · Přistup k jedné z pokladen';
    },
    get tickets(){return tickets;},
    get building(){return front?.group;},
    get opening(){return opening;},
    get gate(){return gate;},
    hull:{o:[[-49500,-11550],[-49180,-11550],[-49180,-11290],[-49500,-11290]],h:50,t:'arena'},
    paved(x,z,pad){return enabled && hallPaving(x,z,pad);},
    floor(x,z,maxY){if(enabled)return hallFloor(x,z,maxY);},
    collide(pos,radius,opts){return enabled && hallCollide(pos,radius,opts,opening,gate);},
    solid(x,y,z){return enabled && hallSolid(x,y,z,opening,gate) && !front?.panes.opening(x,y,z,opening);},
    use(){
      if(!enabled || this.open || blocked() || !walking() || !inside())return false;
      ensureLobby();
      if(!tickets.paid && !tickets.desk)return false;
      input.cancelCombat();
      input.keys?.clear();
      player.speed=0;
      messageTime=0;
      if(!tickets.paid)ui.show();
      else if(tickets.take())handCue('anti_ticket',.56,1.22,scanner);
      else if(tickets.ready())handCue('anti_ticket',.5,.9,scanner);
      return true;
    },
    receive(ev){
      if(ev?.type==='anti-match') {
        if(match?.active)match.receive(ev);
      } else if(ev?.type==='anti-hall' && tickets && inside())tickets.receive(ev);
    },
    update(dt){
      if(!enabled)return;
      if(match?.active) {
        if(!getNet()?.online || getNet()!==tickets.net || blocked())match.exit('Zápas byl přerušen.');
        else match.update(dt);
        return;
      }
      if(messageTime>0)messageTime-=dt;
      if(tickets) {
        if(blocked() || tickets.net!==getNet()) {
          tickets.cancel('Vstup přerušen.');
          ui.panel.close();
        } else {
          tickets.update();
          if(ui.panel.isOpen){
            if(!tickets.desk || !tickets.here)ui.panel.close();
            else if((nextRefresh-=dt)<=0){ui.refresh();nextRefresh=.14;}
          }
        }
      }
      const dx=player.pos.x-HALL.x,dz=player.pos.z-HALL.z;
      const wave=greet(player,getSettings(),blocked());
      if(dx*dx+dz*dz>1650*1650) {
        if(front){front.dispose();front=null;opening=gate=0;passing=insideGate=false;}
        return;
      }
      if(!front && world.terrain.ready(HALL.x,HALL.z))front=buildHall(scene,world.modelDamage);
      if(!front)return;
      const close=Math.abs(dx)<43 && Math.abs(dz-FRONT)<55;
      if(!close && !opening && !gate){front.hide();return;}
      if(!warmed){warmSounds(['anti_ticket','anti_dream','door_open','door_close',greeting]);warmed=true;}
      if(inside() && !blocked())ensureLobby();
      let nearby=doorNear(player.pos,player.y) && !player.inCar;
      if(!nearby)for(const r of getNet()?.remotes.values() ?? []) {
        if(!r.state?.veh && doorNear(r)){nearby=true;break;}
      }
      if(passing!==nearby) {
        passing=nearby;
        sfxAt(nearby?'door_open':'door_close',.46,HALL.x,HALL.z+FRONT,26);
      }
      // The exit sensor works even after a cancellation or a lost connection.
      const permit=inside() && Math.abs(dx)<4.5 && Math.abs(dz-130)<4.6 &&
        (tickets?.carried || behind() || gate>0 && dz<131);
      if(permit!==insideGate){
        insideGate=permit;
        sfxAt(permit?'door_open':'door_close',.53,HALL.x,HALL.z+130,24);
      }
      gate=slide(gate,permit,dt);
      opening=slide(opening,nearby,dt);
      front.doors(opening,gate);
      front.step(dt,player,tickets,wave);
      if(tickets?.phase==='dream')match?.preview?.(tickets.progress);
    },
    dispose(){
      window.removeEventListener('keydown',escape,true);
      window.removeEventListener('pagehide',leave,true);
      release();
      front?.dispose();
      front=null;
    },
  };
}
