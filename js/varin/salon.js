import { Vector3 } from 'three';
import { makeCitizen } from '../citizen.js';
import { baseUid } from '../identity.js';
import { lookCodeFor } from '../characters/appearance.js';
import { nowMs } from '../worldclock.js';
import { createParty, playhead } from './party.js';
import { outside } from './backdrop.js';

export function createSalon({net,suite,root,walking,pose,camera,pool,cleanup,listen,signal,close}) {
  const local=baseUid(net.uid);
  const party=createParty({net,suite,look:lookCodeFor(local),now:nowMs});
  root.classList.add('shared');
  const box=document.createElement('section');
  box.id='salon';
  box.setAttribute('aria-label','Společný salon');
  box.innerHTML='<strong></strong><div></div><p role="status"></p>';
  const list=box.querySelector('div'), status=box.querySelector('p');
  const shade=document.createElement('div');
  shade.id='pairPrompt';
  shade.hidden=true;
  shade.innerHTML=`<section role="dialog" aria-modal="true" aria-labelledby="pairTitle">
    <small>MAISON SÉLÈNE · 18+</small><h2 id="pairTitle"></h2>
    <p>Soukromá poloha pro dva muže s partnerkou z pokoje. Všechny postavy jsou smyšlené, dospělé a souhlasí. Hru uvidíte jen vy dva a každý ji může kdykoli zastavit.</p>
    <p id="pairRole"></p><div><button id="pairNo">Zpět</button><button id="pairYes"></button></div>
    </section>`;
  const role=document.createElement('span');
  role.id='pairRoleTag';
  const yes=shade.querySelector('#pairYes'), no=shade.querySelector('#pairNo');
  root.append(box,shade,role);
  const models=new Map();
  let selected=null, previous='', question='';
  function dismiss() {
    selected=null;
    if (party.link && !party.link.sync) party.stop('Pozvánka byla zrušena.');
    renderList();
    root.focus({preventScroll:true});
  }
  no.onclick=dismiss;
  outside(shade,el=>el===shade,dismiss,signal);
  yes.onclick=()=>{
    if (party.link?.status==='asked') party.accept();
    else if (selected) party.invite(selected);
    selected=null;
    renderList();
  };
  function renderList() {
    const {link}=party;
    const people=Array.from(party.members).filter(([,m])=>m.pose);
    if (selected && (link || !party.eligible(selected))) selected=null;
    const asked=link?.status==='asked';
    const target=asked?link.uid:selected;
    shade.hidden=!target;
    role.hidden=!link?.sync;
    box.hidden=!!link?.sync;
    const prompt=target?(asked?'in':'out')+target:'';
    if (question!==prompt) {
      question=prompt;
      if (target) {
        const name=party.members.get(target).name;
        shade.querySelector('h2').textContent=asked?name+' tě zve ke hře':'Pozvat hráče '+name+'?';
        shade.querySelector('#pairRole').textContent=asked?'Tvoje role je Noé (35). Druhý hráč ovládá Luca (32).':'Tvoje role je Luc (32). Druhý hráč ovládá Noého (35).';
        yes.textContent=asked?'Souhlasím a hraju':'Souhlasím a zvu';
        no.textContent=asked?'Odmítnout':'Zpět';
        no.focus({preventScroll:true});
      } else root.focus({preventScroll:true});
    }
    const key=JSON.stringify([people.map(([uid,v])=>[uid,v.name,party.eligible(uid)]),link?.status,party.notice]);
    if (key===previous) return;
    previous=key;
    list.replaceChildren();
    if (link?.sync) {
      role.textContent=link.host?'Luc · společná hra':'Noé · společná hra';
      return;
    }
    box.querySelector('strong').textContent='Společný salon · '+(people.length+1);
    status.textContent=party.notice || (!people.length?'Přátelé se připojí volbou stejného pokoje a společného salonu.':'');
    if (!party.canPair || people.length && !people.some(([uid])=>party.eligible(uid)))
      status.textContent='Pro společnou polohu jsou potřeba dvě mužské postavy.';
    if (link) {
      status.textContent=link.status==='sent'?'Čekám na souhlas druhého hráče…':'Čekám na potvrzení…';
      const cancel=document.createElement('button');
      cancel.textContent='Zrušit';cancel.onclick=dismiss;
      list.append(cancel);
      return;
    }
    for (const [uid,m] of people) {
      const row=document.createElement('div');
      row.textContent=m.name;
      if (party.eligible(uid)) {
        const b=document.createElement('button');
        b.textContent='Pozvat ke hře'; b.className='pairInvite';
        b.onclick=()=>{selected=uid;renderList()};
        row.append(b);
      }
      list.append(row);
    }
  }

  // Only fully dressed city avatars appear in the salon. Never reparent the
  // public avatar, its skeleton or its shared materials into the private rig.
  const projected=new Vector3();
  function avatar(uid,x,z,h,dt,label) {
    let v=models.get(uid);
    if (!v) {
      const cit=makeCitizen({uid:baseUid(uid)});
      const tag=document.createElement('span');
      tag.className='salonName';tag.textContent=label;root.append(tag);
      walking.add(cit.group);
      cit.group.scale.multiplyScalar(100);
      const shadow=pool(walking,0,0,0,82,58,.81);
      models.set(uid,v={cit,tag,shadow,x,z,h,steps:0});
    }
    const a=uid===net.uid?1:1-Math.exp(-dt*12);
    const dist=Math.hypot(x-v.x,z-v.z)*a;
    v.x+=(x-v.x)*a;v.z+=(z-v.z)*a;
    v.h+=Math.atan2(Math.sin(h-v.h),Math.cos(h-v.h))*a;
    v.steps+=dist*.044;
    const speed=Math.min(3,dist/Math.max(.5,100*dt));
    const obj=v.cit.group;
    obj.position.set(v.x,pose.y,v.z);
    // City avatars face -Z. The hotel's walking convention faces +Z.
    obj.rotation.y=v.h+Math.PI;
    v.shadow.position.set(v.x,pose.y+1.4,v.z);
    obj.visible= Math.hypot(camera.position.x-v.x,camera.position.z-v.z)>47;
    v.shadow.visible=obj.visible;
    v.cit.walk(v.steps,Math.min(1,speed/2.1),0,speed);
    projected.set(v.x,pose.y+197,v.z).project(camera);
    v.tag.hidden=!label || !obj.visible || projected.z<0 || projected.z>=1 || Math.abs(projected.x)>1 || Math.abs(projected.y)>1;
    if (!v.tag.hidden) v.tag.style.transform='translate(-50%,-100%) translate('+((projected.x+1)*innerWidth/2)+'px,'+((1-projected.y)*innerHeight/2)+'px)';
  }
  function drop(uid) {
    const v=models.get(uid);
    v.shadow.removeFromParent();
    v.shadow.geometry.dispose();
    v.shadow.material.dispose();
    v.cit.dispose(); v.tag.remove();models.delete(uid);
  }
  function draw(dt) {
    avatar(net.uid,pose.x,pose.z,pose.heading,dt,'');
    for (const [uid,m] of party.members) if (m.pose) avatar(uid,...m.pose,dt,m.name);
  }
  function tick() {
    if (!net.online) { close();return null; }
    party.tick(pose);
    renderList();
    const l=party.link;
    for (const uid of models.keys()) if (l?.sync || uid!==net.uid && !party.members.has(uid)) drop(uid);
    return l?.sync ? {...l.sync,host:l.host,elapsed:party.elapsed,time:playhead(l.sync,nowMs())} : null;
  }
  listen(document,'visibilitychange',()=>{
    if (document.hidden && party.link) party.stop('Společná hra byla zastavena.');
  });
  cleanup(()=>{party.dispose();for (const uid of models.keys()) drop(uid)});
  return {draw,tick,receive:party.receive,control:party.control,stop:()=>party.stop(),
    escape(){if(selected || party.link && !party.link.sync){dismiss();return true}return false},
    get blocked(){return !shade.hidden}};
}
