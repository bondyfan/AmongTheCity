import { ARMS } from '../armory.js';
import { blocks,bases,sites } from './match-map.js';
import { action,atBase } from './match-rules.js';

const reasons={blast:'Nálož explodovala',eliminated:'Vyřazení soupeře',defused:'Nálož zneškodněna',draw:'Remíza',time:'Čas vypršel'};
const clock=t=>Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
const distance=(a,b)=>Math.ceil(Math.hypot(a.x-b.x,a.z-b.z))+' m';
const set=(el,text)=>{if(el.textContent!==text)el.textContent=text;};
function radar(canvas,g,index,yaw) {
  const c=canvas.getContext('2d');
  c.setTransform(1,0,0,1,0,0);
  c.fillStyle='#0c2430'; c.fillRect(0,0,360,360);
  c.setTransform(4,0,0,4,180,180);
  for(const b of blocks){
    c.fillStyle=b.h>3?'#46606b':'#947454';c.fillRect(b.x0,b.z0,b.w,b.d);
  }
  c.textAlign='center';c.textBaseline='middle';c.font='bold 6px system-ui';
  for(const q of (g.mode==='bomb' ? sites : [])){
    c.fillStyle=g.bomb?.name===q.name?'#ff3d26':'#ffc490';c.fillText(q.name,q.x,q.z);
  }
  const p=g.players[index];
  if(g.phase==='staging'||g.phase==='count'){
    const b=bases[p.team];c.strokeStyle='#c7fff7';c.lineWidth=.6;
    c.beginPath();c.arc(b.x,b.z,3.35,0,Math.PI*2);c.stroke();
  }
  for(const q of g.players) if(q.team===p.team && q.hp>0 && q!==p) {
    c.fillStyle='#75ddd4';c.beginPath();c.arc(q.x,q.z,1.4,0,Math.PI*2);c.fill();
  }
  if(g.bomb) {
    c.fillStyle='#ff4026';c.beginPath();c.arc(g.bomb.x,g.bomb.z,1.8,0,Math.PI*2);c.fill();
  }
  c.translate(p.x,p.z);c.rotate(-yaw);
  c.fillStyle='#f6faf7';c.beginPath();c.moveTo(0,-3.3);c.lineTo(2.2,2);c.lineTo(0,1);c.lineTo(-2.2,2);c.fill();
}
function hint(g,p,sec,locked) {
  if(g.reason) return reasons[g.reason]+'  ·  '+(g.phase==='end'?'Návrat do haly':'Další kolo')+' za '+sec+' s';
  if(!p.hp)return 'Jsi vyřazený do konce kola';
  if(g.phase==='staging')return atBase(p) ? 'Zůstaň na startu. Čekáme na ostatní.' : 'W A S D   •   Dojdi do kruhu START   ·   '+distance(p,bases[p.team]);
  if(g.phase==='count')return 'Zůstaň na startu';
  const act=action(g,p);
  if(act)return p.progress ? act.name+'   '+Math.round(p.progress*100)+' %' : 'Stůj a drž E   ·   '+act.name;
  if(g.bomb)return 'Nálož na '+g.bomb.name+'   ·   '+distance(p,g.bomb)+'   ·   '+(p.team?'Braň ji':'Zneškodni ji');
  if(!locked)return 'Klikni pro ovládání myší   ·   Šipky otáčejí kameru';
  if (g.mode==='bomb')return (p.team?'Polož nálož':'Braň stanoviště')+'   ·   A '+distance(p,sites[0])+'   ·   B '+distance(p,sites[1]);
  return '';
}
export function makeHud(root,controls,exit,signal) {
  root.insertAdjacentHTML('beforeend',`
    <div class="am-hud" hidden>
      <div class="am-scope" hidden></div><div class="am-hit"></div>
      <div class="am-head">
        <div class="am-score"><span class="am-blue"></span><b></b><span class="am-red"></span></div><em></em>
      </div>
      <canvas class="am-radar" width="360" height="360"></canvas>
      <div class="am-counter"></div><div class="am-hint"><span></span><i></i></div>
      <div class="am-cross"></div>
      <div class="am-status"></div><div class="am-ammo"></div>
      <div class="am-keys">WASD pohyb　·　2–7 zbraně　·　Levé střelba　·　Pravé míření　·　R přebít　·　Esc odejít</div>
    </div>
    <div class="am-team">
      <section class="am-card" role="dialog" aria-modal="true" aria-label="Výběr týmu">
        <small>ANTI STRIKE　 /　 SLUNEČNÍ DVŮR</small>
        <h2>Vyber si tým</h2>
        <p></p>
        <div class="am-sides">
          <button type="button" class="am-blue">Policie<span></span></button>
          <button type="button" class="am-red">Teroristé<span></span></button>
        </div>
        <div class="am-note">Spojujeme hráče…</div>
      </section>
    </div>
    <button class="am-exit" type="button">Odejít　Esc</button>`);
  const el=sel=>root.querySelector(sel);
  const team=el('.am-team'),hud=el('.am-hud'),note=el('.am-note');
  const buttons=[...team.querySelectorAll('button')];
  const choose=i=>{controls.team=i;controls.changed=true;};
  for(const [i,b] of buttons.entries())b.addEventListener('click',()=>choose(i),{signal});
  el('.am-exit').addEventListener('click',()=>exit(),{signal});
  let outside=null,released=false;
  team.addEventListener('pointerdown',e=>{outside=e.target===team ? e.pointerId : null;released=false;},{signal});
  team.addEventListener('pointercancel',()=>{outside=null;released=false;},{signal});
  team.addEventListener('pointerup',e=>{
    released=e.pointerId===outside && e.target===team && document.elementFromPoint(e.clientX,e.clientY)===team;
    outside=null;
  },{signal});
  team.addEventListener('click',e=>{
    if(released && e.target===team)exit();
    released=false;
  },{signal});
  let stamp=0;
  return (g,i,now,arms,hit,hurt,locked)=>{
    const p=g.players[i],sec=Math.max(0,Math.ceil((g.until-now)/1000));
    team.hidden=g.phase!=='teams';
    hud.hidden=!team.hidden;
    if(!team.hidden) {
      const capacity=Math.ceil(g.players.length/2);
      set(el('.am-card p'),(g.mode==='bomb'?'Demolice. Teroristé pokládají nálož na A nebo B. Policie chrání obě místa.':'Eliminace. Vyřaď soupeřův tým.')+' Dojdi na start a vyhraj dvě kola.');
      for(const [index,b] of buttons.entries()) {
        const used=g.players.filter(q=>q.team===index).length;
        b.disabled=used>=capacity && p.team!==index;
        b.setAttribute('aria-pressed',String(p.team===index));
        set(b.lastChild,(p.team===index?'Tvůj tým  ·  ':'')+used+' / '+capacity);
      }
      set(note,p.team===null?'Vyberte si opačné strany. Po rozdělení se otevřou dveře.':'Čekáme na ostatní hráče…');
      return;
    }
    const label=bases[p.team].label;
    set(el('.am-score .am-blue'),'P '+g.score[0]);
    set(el('.am-score .am-red'),g.score[1]+' T');
    set(el('.am-score b'),g.until?clock(sec):'START');
    el('.am-score b').style.color=g.bomb?'#ff835f':'';
    set(el('.am-head em'),'KOLO '+g.round+'   /   '+(g.mode==='bomb'?'DEMOLICE':'ELIMINACE'));
    set(el('.am-counter'),g.reason?(g.winner===null?'Remíza':g.winner===p.team?'Vítězství':'Porážka'):g.phase==='count'?String(sec):'');
    const text=hint(g,p,sec,locked);
    el('.am-hint').hidden=!text;
    set(el('.am-hint span'),text);
    el('.am-hint i').style.transform='scaleX('+p.progress+')';
    el('.am-hit').style.opacity=String(Math.max(0,(hurt-now)/370));
    const status=el('.am-status');
    status.classList.toggle('am-red',!!p.team);
    status.classList.toggle('am-blue',!p.team);
    set(status,label+'   ·   '+p.hp+' HP   ·   '+p.kills+' KO');
    const mag=p.reload?'Přebíjím':p.mag+' / '+p.reserve;
    set(el('.am-ammo'),ARMS[p.slot].label+(arms.scoped?'   '+arms.magnification+'×':'')+'   ·   '+mag);
    el('.am-cross').hidden=!p.hp||arms.scoped&&hit<now;
    el('.am-cross').classList.toggle('hit',hit>now);
    el('.am-scope').hidden=!p.hp||!arms.scoped;
    if(now>stamp){radar(el('.am-radar'),g,i,controls.yaw);stamp=now+50;}
  };
}
