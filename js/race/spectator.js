import { el } from '../panel.js';
import { formatTime } from '../../server-city/races/course.js';
import { button } from './panels.js';

// Smooth the boom around the recorded car, never the position of the car.
// A change of rider is a cut, even if they are kilometres apart.
export function chaseCamera() {
  let subject, yaw;
  return (camera,ghost,dt)=>{
    const {x,y,z,heading}=ghost.pose;
    if (subject!==ghost) {
      yaw=heading;
      subject=ghost;
    } else {
      const turn=heading-yaw;
      yaw+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-7*dt));
    }
    const dx=Math.sin(yaw), dz=Math.cos(yaw);
    camera.position.set(x+dx*8.6,y+3.75,z+dz*8.6);
    camera.lookAt(x-dx*2.7,y+1.25,z-dz*2.7);
  };
}

export function spectatorHud(watch,finishMs,bestMs,results,restart,duel) {
  const root=el('div','db-watch');
  const info=el('div','db-watch-info panel');
  const title=el('strong'), time=el('time'), stats=el('div','db-watch-stats');
  const header=el('div','db-watch-head');
  header.append(title,time);
  info.append(header,stats,el('small','','Tvůj čas v cíli · '+formatTime(finishMs)));
  const controls=el('div','db-watch-controls panel');
  const change=button('←  Přepnout  →',()=>{ watch.switchView(); update(); });
  const show=button('Výsledky · E',results,true), again=button(duel?'Jet sólo · R':'Znovu · R',restart);
  const shortcuts={ArrowLeft:change,ArrowRight:change,KeyE:show,KeyR:again};
  controls.append(change,show,again);
  root.append(info,controls);
  document.exitPointerLock?.();
  document.body.append(root);
  document.body.classList.add('db-watching');
  function keys(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || document.body.dataset.panelOpen) return;
    const control=shortcuts[e.code];
    if (!control) return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) control.click();
  }
  window.addEventListener('keydown',keys,true);
  let last;
  function update() {
    const g=watch.current;
    time.textContent=formatTime(g.live ? g.ms : watch.ms);
    change.hidden=watch.active.length<2;
    if (g===last) return;
    last=g;
    info.classList.toggle('is-own',g.personal);
    if (g.live) {
      info.style.setProperty('--ghost','#ff947c');
      title.textContent='Živě · '+g.name;
      stats.textContent='Duel · čekám na dojezd';
      return;
    }
    info.style.removeProperty('--ghost');
    title.textContent=(g.personal?'Tvůj duch · ':'Sleduješ · ')+g.name;
    const pb=g.personal ? bestMs : g.run.bestMs;
    stats.textContent='Čas jízdy '+formatTime(g.run.ms)+'   ·   Osobní rekord '+(pb ? formatTime(pb) : 'nezjištěn');
  }
  update();
  return {
    update,
    close() {
      window.removeEventListener('keydown',keys,true);
      document.body.classList.remove('db-watching');
      root.remove();
    }
  };
}
