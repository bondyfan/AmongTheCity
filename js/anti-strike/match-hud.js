import { ARMS } from '../armory.js';
import { blocks,bases,sites } from './match-map.js';
import { action } from './match-rules.js';
import { atBase, atRack, canEnter, capacity, occupied, openLane, paths, preparing, stagingSolids, teamName, laneX, laneZ } from './match-route.js';

const reasons={blast:'Nálož explodovala',eliminated:'Vyřazení soupeře',defused:'Nálož zneškodněna',draw:'Remíza',time:'Čas vypršel'};
const clock=t=>Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
const distance=(a,b)=>Math.ceil(Math.hypot(a.x-b.x,a.z-b.z))+' m';
const set=(el,text)=>{if(el.textContent!==text)el.textContent=text;};
function radar(canvas,g,index,yaw) {
  const c=canvas.getContext('2d');
  c.setTransform(1,0,0,1,0,0);
  c.fillStyle='#0c2430'; c.fillRect(0,0,360,360);
  const prep=preparing(g);
  if(prep)c.setTransform(3.55,0,0,3.55,210,180);
  else c.setTransform(4,0,0,4,180,180);
  for(const b of blocks){
    c.fillStyle=b.h>3?'#46606b':'#947454';c.fillRect(b.x0,b.z0,b.w,b.d);
  }
  c.textAlign='center';c.textBaseline='middle';c.font='bold 6px system-ui';
  for(const q of (g.mode==='bomb' ? sites : [])){
    c.fillStyle=g.bomb?.name===q.name?'#ff3d26':'#ffc490';c.fillText(q.name,q.x,q.z);
  }
  const p=g.players[index];
  if(prep){
    c.fillStyle='#708793';
    for(const b of stagingSolids)c.fillRect(b.x0,b.z0,b.w,b.d);
    for(const [i,r] of paths.entries()){
      if(p.team!==null && p.team!==i)continue;
      c.strokeStyle=c.fillStyle=i?'#ffa36e':'#64eaff';
      const s=i?1:-1;
      c.beginPath();c.moveTo(-50,r.entry.z);c.lineTo(laneX,r.entry.z);
      c.lineTo(laneX,s*laneZ);c.lineTo(r.line.x,s*laneZ);c.lineTo(r.line.x,r.line.z);
      c.lineWidth=.85;c.stroke();
      for(const b of [r.rack,r.line])c.fillRect(b.x0,b.z0,b.w,b.d);
      c.fillStyle='#ed5348';
      for(const b of [!openLane(g,i)&&r.shutter, !canEnter(g,i)&&r.entry])
        if(b)c.fillRect(b.x0,b.z0,Math.max(b.w,1),Math.max(b.d,1));
    }
  }
  for(const q of g.players) if((prep||q.team===p.team) && q.hp>0 && q!==p) {
    c.fillStyle=q.team===null?'#c7cbd3':q.team?'#ffa36e':'#75ddd4';
    c.beginPath();c.arc(q.x,q.z,1.4,0,Math.PI*2);c.fill();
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
  if(p.team===null){
    const full=[0,1].find(i=>!canEnter(g,i));
    return full===undefined?'Projdi branou svého týmu':'Volný vstup  ·  '+teamName(g.mode,1-full);
  }
  if(g.phase==='count')return 'Zůstaň na startovní čáře';
  if(preparing(g)){
    const r=paths[p.team];
    if(!p.armed){
      if(atRack(p))return 'E   ·   Vzít repliku S30';
      if(p.x<laneX+4 && Math.abs(p.z)<41.5)return 'Sleduj šipky k výdeji svého týmu';
      return 'Dojdi k výdeji  ·  '+distance(p,r.rack);
    }
    if(g.phase==='teams')return 'Čekáme, až všichni projdou branou';
    if(!openLane(g,p.team))return 'Čekáme na výzbroj spoluhráčů';
    if(atBase(p))return 'Zůstaň na čáře  ·  Připraveno '+g.players.filter(atBase).length+' / '+g.players.length;
    return 'Dojdi na startovní čáru  ·  '+distance(p,bases[p.team]);
  }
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
      <div class="am-keys"></div>
    </div>
    <button class="am-exit" type="button">Odejít　Esc</button>`);
  const el=sel=>root.querySelector(sel);
  const hud=el('.am-hud');
  el('.am-exit').addEventListener('click',()=>exit(),{signal});
  let stamp=0;
  return (g,i,now,arms,hit,hurt,locked)=>{
    const p=g.players[i],sec=Math.max(0,Math.ceil((g.until-now)/1000));
    hud.hidden=false;
    const choosing=p.team===null, prep=preparing(g);
    const label=choosing?'01  /  DEAD DUST':teamName(g.mode,p.team);
    const count=j=>occupied(g,j)+'/'+capacity(g);
    const mark=j=>teamName(g.mode,j).charAt(0);
    set(el('.am-score .am-blue'),mark(0)+' '+(choosing?count(0):g.score[0]));
    set(el('.am-score .am-red'),(choosing?count(1):g.score[1])+' '+mark(1));
    set(el('.am-score b'),g.until?clock(sec):choosing?'TÝMY':'START');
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
    status.classList.toggle('am-blue',p.team===0);
    set(status,prep?label:label+'   ·   '+p.hp+' HP   ·   '+p.kills+' KO');
    const help=p.armed?'Střelba až po startu':'E vzít repliku';
    set(el('.am-keys'),prep?'WASD pohyb　·　Klikni pro myš nebo se rozhlížej šipkami　·　'+help+'　·　Esc odejít':
      'WASD pohyb　·　2–7 zbraně　·　Levé střelba　·　Pravé míření　·　R přebít　·　Esc odejít');
    el('.am-ammo').hidden=!p.armed;
    const mag=p.reload?'Přebíjím':p.mag+' / '+p.reserve;
    set(el('.am-ammo'),ARMS[p.slot].label+(arms.scoped?'   '+arms.magnification+'×':'')+'   ·   '+mag);
    el('.am-cross').hidden=!p.armed||!p.hp||arms.scoped&&hit<now;
    el('.am-cross').classList.toggle('hit',hit>now);
    el('.am-scope').hidden=!p.armed||!p.hp||!arms.scoped;
    if(now>stamp){radar(el('.am-radar'),g,i,controls.yaw);stamp=now+50;}
  };
}
