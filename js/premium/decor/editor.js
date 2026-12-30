import {el,makePanel} from '../../panel.js';
import {pieces,finishes,CAP} from './model.js';
import {snap,bounds,fits,blocksExit} from './space.js';
import {floorPlan} from './plan.js';
import {pantry} from './pantry.js';

function button(title,act,cls='') {
  const b=el('button',cls,title);
  b.type='button';
  b.addEventListener('click',act);
  return b;
}

export function editor(ctx,home,room) {
  const {space,renderer,canEdit,position,save}=room;
  let tab=0, selected=-1, draft, pending=0;
  const thumbnails=[];
  function clearPhotos() {
    pending++;
    while(thumbnails.length) URL.revokeObjectURL(thumbnails.pop());
  }
  const launch=button('Zařídit byt',open,'dc-launch');
  if(!space.unit) launch.textContent='Zařídit dům';
  launch.title=launch.textContent+' (Home)';
  launch.append(el('kbd','','Home'));
  const panel=makePanel({title:home.name,onClose(){
    clearPhotos();
    body.replaceChildren();
    draft=null;
    renderer.draw(-1);
    check();
    launch.focus({preventScroll:true});
  }});
  panel.root.classList.add('dc-back');
  panel.card.setAttribute('aria-label',home.name);
  panel.sub.textContent=(space.fi+1)+'. podlaží';
  const tabs=el('div','dc-tabs'), body=el('div','dc-content');
  const message=el('p','dc-message');
  message.setAttribute('role','status');
  function say(text,warn=false) {
    message.textContent=text;
    message.classList.toggle('warn',warn);
  }
  const plan=floorPlan(space,p=>{
    if(draft) return move(p);
    const i=room.layout.items.findIndex(a=>{
      const b=bounds(a);
      return !a.stored && p.u>=b.u0 && p.u<=b.u1 && p.v>=b.v0 && p.v<=b.v1;
    });
    if(i>=0) select(i);
  });
  const title=el('strong','dc-name');
  const commit=button('Umístit',apply,'dc-yes');
  const rotate=button('Otočit 90°',()=>move({r:(draft.r+1)%4}));
  const keys={ArrowLeft:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1],ArrowRight:[1,0]};
  function nudge([u,v]) {
    move({u:snap(draft.u+u*.1),v:snap(draft.v+v*.1)});
  }
  function guard() {
    if(panel.isOpen && canEdit()) return true;
    if(panel.isOpen) say('Teď nelze upravovat. Uložené vybavení zůstane doma.',true);
    return false;
  }
  function errorFor(a) {
    const items=room.layout.items;
    if(selected<0 && items.length>=CAP) return 'Na tomto podlaží je plno. Uvolni místo v úschově.';
    if(a.type==='portrait' && items.filter((b,i)=>i!==selected && !b.stored && b.type==='portrait').length>=4)
      return 'Vystavit můžeš až čtyři fotky na podlaží.';
    const player=position();
    return fits(space,a,items,selected,player) ||
      (blocksExit(space,items,selected,player,a) ? 'Tudy vede cesta ke dveřím.' : '');
  }
  function move(change) {
    if(!draft || !guard()) return;
    const {area}=space;
    const a={...draft,...change};
    if(a.u<area.u0 || a.u>area.u1 || a.v<area.v0 || a.v>area.v1) return;
    draft=a;
    const error=errorFor(a);
    plan.draw(room.layout,position(),draft,selected,error);
    renderer.draw(selected,draft,error);
    say(error || 'Vyber místo na plánku nebo použij šipky. R otočí nábytek.',!!error);
    commit.disabled=!!error;
    title.textContent=pieces[a.type][0]+' · '+a.r*90+'°';
  }
  function persist(next,text,stay=0) {
    if(!guard()) return false;
    if(!save(next)) {
      say('Uložení selhalo. Zkontroluj volné místo a znovu vstup do bytu.',true);
      return false;
    }
    show(stay);
    say(text);
    return true;
  }
  function apply() {
    if(!draft || !guard()) return;
    const error=errorFor(draft);
    if(error) return say(error,true);
    const items=room.layout.items.slice();
    items[selected<0 ? items.length : selected]=draft;
    persist({...room.layout,items},'Uloženo · '+pieces[draft.type][0]);
  }
  function store() {
    const items=room.layout.items.slice();
    items[selected]={...items[selected],stored:true};
    persist({...room.layout,items},'V úschově. Vrátíš přes Nábytek.');
  }
  function release() {
    if(!guard() || !room.layout.items[selected]?.stored) return;
    const cancel=button('Ponechat v úschově',()=>select(selected));
    const confirm=button('Vrátit do katalogu',()=>{
      const items=room.layout.items.filter((_,i)=>i!==selected);
      persist({...room.layout,items},'Místo v úschově je volné.',1);
    });
    const label=pieces[room.layout.items[selected].type][0];
    body.replaceChildren(el('strong','',label),cancel,confirm);
    say('Tento kus můžeš kdykoliv znovu přidat zdarma. Fotky zůstanou v albu.');
    cancel.focus();
  }
  function select(index,add) {
    if(!guard()) return;
    clearPhotos();
    selected=index;
    draft={...(add ?? room.layout.items[index]),stored:false};
    const controls=el('div','dc-buttons');
    Object.entries(keys).forEach(([key,dir],i)=>{
      const b=button(['←','↑','↓','→'][i],()=>nudge(dir));
      b.setAttribute('aria-label','O 10 cm '+['vlevo','nahoru','dolů','vpravo'][i]);
      controls.append(b);
    });
    const row=el('div','dc-buttons');
    row.append(commit,button('Zpět',()=>show(tab)));
    if(index>=0) row.append(room.layout.items[index].stored ? button('Uvolnit místo',release) : button('Do úschovy',store));
    if(draft.type==='portrait') row.append(button('Vybrat fotku',photos));
    controls.append(rotate);
    body.replaceChildren(title,plan.canvas,controls,row);
    const {area}=space;
    move({u:Math.max(area.u0,Math.min(area.u1,draft.u)),v:Math.max(area.v0,Math.min(area.v1,draft.v))});
    panel.body.scrollTop=0;
    rotate.focus({preventScroll:true});
  }
  function add(type) {
    const player=position();
    const a={type,u:snap(player.u),v:snap(player.v),r:0};
    const {area}=space;
    // Face the player, with enough distance to see the picture in context.
    let best=Infinity;
    for(let i=area.u0+.4;i<area.u1;i+=.3) for(let j=area.v0+.4;j<area.v1;j+=.3) {
      const u=snap(i),v=snap(j), du=player.u-u,dv=v-player.v;
      const r=(Math.round(Math.atan2(du,dv)*2/Math.PI)+4)%4;
      const d=type==='portrait' ? Math.abs(Math.hypot(du,dv)-2.4)+.3*Math.min(Math.abs(du),Math.abs(dv))
        : du*du+dv*dv;
      if(d<best && !fits(space,{...a,u,v,r},room.layout.items,-1,player)) {
        best=d; a.u=u; a.v=v; a.r=r;
      }
    }
    select(-1,a);
    if(type==='portrait') photos();
  }
  async function photos() {
    if(!guard()) return;
    const token=++pending;
    say('Načítám fotky ze Studia…');
    try {
      const {listShots}=await import('../studio/album.js');
      if(token!==pending) return;
      const rows=(await listShots(ctx)).filter(a=>a.kind==='photo');
      if(token!==pending || !guard()) return;
      if(!rows.length) return say('Album je prázdné. Fotku pořídíš v mobilu ve Studiu.');
      say('Fotka se ukáže jen tobě. Hosté uvidí obrázek krajiny.');
      const back=button('Zpět ke stojanu',()=>select(selected,draft));
      const grid=el('div','dc-grid dc-album');
      body.replaceChildren(back,grid);
      for(const row of rows) {
        const tile=button(row.title,()=>select(selected,{...draft,photo:row.id}));
        const img=el('img');
        img.alt='';
        img.loading='lazy';
        img.src=URL.createObjectURL(row.poster);
        thumbnails.push(img.src);
        tile.prepend(img);
        grid.append(tile);
      }
      back.focus();
    } catch { if(token===pending) say('Album se nepodařilo otevřít.',true); }
  }
  function storage() {
    const bag=ctx.world.stores?.bag;
    const shelf=pantry(bag,home,ctx.profileKey());
    const rows=shelf?.list();
    if(!shelf || !rows.length) return say(shelf?'Dej sem potraviny z tašky po nákupu.':'Taška teď není dostupná.');
    function transfer(id,deposit) {
      if(!guard()) return;
      if(ctx.world.stores?.bag!==bag || !shelf.transfer(id,deposit))
        return say('Přesun se nezdařil. Zkontroluj místo v tašce a úložišti.',true);
      show(3);
      say(deposit?'Uloženo do spíže.':'Vráceno do tašky.');
    }
    for(const q of rows) {
      const row=el('div','dc-buttons');
      if(q.carried) row.append(button('Uložit 1 ks',()=>transfer(q.id,true)));
      if(q.stored) row.append(button('Vzít 1 ks',()=>transfer(q.id,false)));
      body.append(el('strong','',q.name),el('span','','Taška '+q.carried+' · Spíž '+q.stored),row);
    }
  }
  function show(next) {
    clearPhotos();
    if(draft) renderer.draw(-1);
    draft=null; selected=-1;
    tab=next;
    const layout=room.layout;
    [...tabs.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===tab)));
    body.replaceChildren();
    say('');
    const list=el('div','dc-grid');
    if(tab===0) {
      plan.draw(layout,position());
      body.append(plan.canvas,button('Převléct se',()=>{
        if(!guard()) return;
        panel.close();
        window.dispatchEvent(new CustomEvent('atc:closet'));
      }),list);
      say('Vyber nábytek na plánku nebo v seznamu. Modrý bod jsi ty.');
      layout.items.forEach((a,i)=>{ if(!a.stored) list.append(button(pieces[a.type][0],()=>select(i))); });
    } else if(tab===1) {
      const stored=el('div','dc-grid');
      layout.items.forEach((a,i)=>{ if(a.stored) stored.append(button(pieces[a.type][0],()=>select(i))); });
      if(stored.childElementCount) body.append(el('strong','','Úschova'),stored);
      for(const [type,[label]] of Object.entries(pieces)) list.append(button(label,()=>add(type)));
      body.append(el('strong','','Nový nábytek'),list);
      say('Vybavení je součástí domova. Využito '+layout.items.length+' z '+CAP+' míst včetně úschovy.');
    } else if(tab===2) {
      for(const [key,options] of Object.entries(finishes)) {
        const choices=el('div','dc-grid');
        options.forEach(([label,col],i)=>{
          const b=button(label,()=>persist({...layout,[key]:i},'Uloženo · '+label,2));
          b.setAttribute('aria-pressed',String(i===layout[key]));
          if(key!=='light') b.style.borderLeft='12px solid #'+col.toString(16).padStart(6,'0');
          choices.append(b);
        });
        body.append(el('strong','',{wall:'Stěny',floor:'Podlaha',light:'Osvětlení'}[key]),choices);
      }
    } else storage();
    panel.body.scrollTop=0;
    tabs.children[tab].focus({preventScroll:true});
  }
  for(const [i,text] of ['Domov','Nábytek','Vzhled','Spíž'].entries()) tabs.append(button(text,()=>show(i)));
  panel.body.append(tabs,body);
  panel.card.append(message);
  document.body.append(launch);
  function open() {
    if(document.body.dataset.panelOpen || !canEdit()) return;
    ctx.input.cancelCombat?.();
    ctx.input.keys?.clear();
    panel.open();
    show(0);
  }
  function key(e) {
    if(e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if(!panel.isOpen) {
      if(e.code!=='Home' || launch.hidden || e.repeat || e.target.closest?.('input,textarea,[contenteditable]')) return;
      e.preventDefault(); e.stopPropagation();
      return open();
    }
    if(!panel.root.contains(e.target) && e.key!=='Tab') return;
    if(e.key==='Escape') return; // makePanel owns Escape and the backdrop.
    e.stopPropagation();
    if(e.key==='Tab') {
      const buttons=[...panel.card.querySelectorAll('button:not(:disabled)')];
      const i=buttons.indexOf(document.activeElement);
      buttons[(i+(e.shiftKey?-1:1)+buttons.length)%buttons.length]?.focus();
      e.preventDefault();
    } else if(draft && plan.canvas.isConnected && (keys[e.code] || e.code==='KeyR')) {
      e.preventDefault();
      if(keys[e.code]) nudge(keys[e.code]);
      else rotate.click();
    }
  }
  window.addEventListener('keydown',key,true);
  function check() {
    const allowed=canEdit();
    launch.hidden=!allowed;
    if(panel.isOpen && !allowed) say('Úpravy teď nejsou dostupné. Vybavení zůstane uložené.',true);
  }
  check();
  return {check,isOpen:()=>panel.isOpen,dispose(){
    window.removeEventListener('keydown',key,true);
    panel.close();
    panel.root.remove();
    launch.remove();
  }};
}
