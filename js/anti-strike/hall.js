import { audioGraph, handCue, sfxAt, warmSounds } from '../audio.js';
import { regionId } from '../regions.js';
import { HALL, FRONT, atDesk, inLobby, hallCollide, hallSolid, hallFloor } from './hall-site.js';
import { buildHall } from './hall-mesh.js';
import { ticketPanel } from './hall-ui.js';
import { Tickets } from './hall-tickets.js';
import { createMatch } from './match.js';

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

// No city weapon or inventory mutation. The replicas, hit points and round
// clock live exclusively in the match. The local avatar stays in the foyer.
export function createHall({scene, world, player, getNet, input, walking, blocked}) {
  const enabled=regionId()==='cz';
  let front, tickets, ui, match, stopDream, opening=0, passing=false, message='', messageTime=0;
  let admitted=false, warmed=false, nextRefresh=0;
  const idle={active:false};
  const notice=text=>{ message=text; messageTime=4; };
  function dismiss() {
    input.cancelCombat();
    ui.dream(false);
    stopDream?.();
    stopDream=null;
    if (!admitted) tickets.cancel();
  }
  function ensureLobby() {
    const net=getNet();
    if (ui && tickets.net===net) return;
    if (ui) {
      ui.panel.close();
      ui.panel.root.remove();
      match?.dispose();
    }
    match=net ? createMatch({net,onExit(text) {
      input.cancelCombat();
      notice(text || 'Výbava vrácena. Vítej zpět v hale.');
    }}) : null;
    tickets=new Tickets({
      net,player,
      onDream() {
        ui.dream(true);
        stopDream=handCue('anti_dream',.78,1,()=>scanner(true));
      },
      onEnter(session) {
        if (!match?.enter(session)) return false;
        admitted=true;
        ui.panel.close();
        admitted=false;
        return true;
      },
      onCancel(reason) {
        ui.panel.close();
        notice(reason);
      },
    });
    ui=ticketPanel(tickets,{
      onClose:dismiss,
      onBuy:()=>handCue('anti_ticket',.76,1,scanner),
      onReady:()=>handCue('anti_ticket',.45,1.22,scanner),
    });
  }
  function doorNear(p,y=p.y) {
    return Math.abs(p.x-HALL.x)<4.4 && Math.abs(p.z-HALL.z-FRONT)<5 && Math.abs(y-HALL.y)<2.5;
  }
  return {
    get match(){ return match || idle; },
    get inside(){ return enabled && inLobby(player.pos,player.y); },
    get open(){ return !!(ui?.panel.isOpen || match?.active); },
    get hint(){
      if (!enabled || this.open) return;
      if (messageTime>0) return message;
      if (atDesk(player.pos,player.y)) return '<kbd>E</kbd> Anti Strike · Vstupenky';
      if (inLobby(player.pos,player.y) || doorNear(player.pos,player.y))
        return 'Anti Strike · Pokladny jsou před branou 01';
    },
    get tickets(){ return tickets; },
    get building(){ return front?.group; },
    get opening(){ return opening; },
    hull:{o:[[-49500,-11550],[-49180,-11550],[-49180,-11290],[-49500,-11290]],h:50,t:'arena'},
    floor(x,z,maxY){ if (enabled) return hallFloor(x,z,maxY); },
    collide(pos,radius,opts){ return enabled && hallCollide(pos,radius,opts,opening); },
    solid(x,y,z){ return enabled && hallSolid(x,y,z,opening); },
    use(){
      if (!enabled || this.open || blocked() || !walking() || !atDesk(player.pos,player.y)) return false;
      ensureLobby();
      input.cancelCombat();
      input.keys?.clear();
      player.speed=0;
      ui.show();
      return true;
    },
    receive(ev){
      if (ev?.type==='anti-match') {
        if (match?.active) match.receive(ev);
      } else if (ev?.type==='anti-hall' && ui?.panel.isOpen) tickets.receive(ev);
    },
    update(dt){
      if (!enabled) return;
      if (match?.active) {
        if (!getNet()?.online || blocked()) match.exit('Zápas byl přerušen.');
        else match.update(dt);
        return;
      }
      if (ui?.panel.isOpen) {
        if (blocked() || !tickets.here || tickets.net!==getNet()) ui.panel.close();
        else {
          tickets.update();
          if ((nextRefresh-=dt)<=0) { ui.refresh(); nextRefresh=.14; }
        }
      }
      if (messageTime>0) messageTime-=dt;
      const dx=player.pos.x-HALL.x, dz=player.pos.z-HALL.z;
      if (dx*dx+dz*dz>1650*1650) {
        if (front) { front.dispose(); front=null; }
        return;
      }
      if (!front && world.terrain.ready(HALL.x,HALL.z)) front=buildHall(scene,world.terrain);
      if (!front) return;
      const close=Math.abs(dx)<43 && Math.abs(dz-FRONT)<45;
      front.light.visible=close;
      if (!close && !opening) return;
      if (!warmed) { warmSounds(['anti_ticket','anti_dream','door_open','door_close']); warmed=true; }
      let nearby=doorNear(player.pos,player.y) && !player.inCar;
      if (!nearby) for (const r of getNet()?.remotes.values() ?? []) {
        if (!r.state?.veh && doorNear(r)) { nearby=true; break; }
      }
      if (passing!==nearby) {
        passing=nearby;
        sfxAt(nearby ? 'door_open':'door_close',.46,HALL.x,HALL.z+FRONT,26);
      }
      const next=Math.min(1,Math.max(0,opening+(nearby ? 1 : -1)*dt*2.5));
      if (opening!==next) { opening=next; front.doors(opening); }
    },
    dispose(){
      match?.dispose();
      ui?.panel.close();
      ui?.panel.root.remove();
      front?.dispose();
      front=match=ui=tickets=null;
    },
  };
}
