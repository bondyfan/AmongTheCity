export function flightHud(m,signal,action,drag) {
  const ui=document.createElement('div');
  ui.id='atc-launch';
  ui.style.setProperty('--beam',m.color);
  ui.innerHTML=`
<style>
body.atc-in-flight > :not(#game):not(#atc-launch){visibility:hidden!important}
#atc-launch {position:fixed;inset:0;z-index:2147483600;color:#f8fcff;font:500 14px/1.35 system-ui;
  cursor:grab;touch-action:none;user-select:none;text-shadow:0 2px 6px #000b}
#atc-launch:active{cursor:grabbing}
#atc-launch header,#atc-launch footer{display:flex;padding:clamp(14px,3vw,42px);position:absolute;left:0;right:0;
  justify-content:space-between;align-items:flex-start;gap:12px;pointer-events:none}
#atc-launch header{top:0;background:linear-gradient(#041326a6,transparent);padding-bottom:68px}
#atc-launch footer{bottom:0;background:linear-gradient(transparent,#030b1ccc);padding-top:58px;align-items:end}
#atc-launch small{display:block;color:var(--beam);font:700 12px/1.5 ui-monospace,monospace;letter-spacing:1.55px;text-transform:uppercase}
#atc-launch b{font-size:clamp(20px,2.1vw,32px);font-weight:550;letter-spacing:-.7px;font-variant-numeric:tabular-nums}
#atc-launch .stats{text-align:right}
#atc-launch em{display:block;font:550 14px/1.8 ui-monospace,monospace;letter-spacing:.5px}
#atc-launch .stamp{position:absolute;top:19%;left:10%;pointer-events:none;
  font:500 clamp(29px,5vw,62px)/1.2 ui-monospace,monospace;letter-spacing:1px}
#atc-launch nav{display:flex;flex-wrap:wrap;gap:6px;max-width:76%;justify-content:flex-end;margin-left:auto}
#atc-launch button{pointer-events:auto;background:#081526cb;color:white;border:1px solid #d5f4ff4a;
  border-radius:7px;cursor:pointer;font:550 13px/1.4 system-ui;padding:9px 13px}
#atc-launch button:hover,#atc-launch button:focus-visible{border-color:var(--beam);background:#143452}
#atc-launch button.primary{background:var(--beam);color:#08202d;font-weight:700}
#atc-launch kbd{font:bold 12px ui-monospace,monospace;opacity:.72;margin-right:8px}
#atc-launch .fade{background:#030712;position:absolute;inset:0;pointer-events:none;opacity:0}
#atc-launch.clean header,#atc-launch.clean footer,#atc-launch.clean .stamp{display:none}
@media(max-width:760px){#atc-launch .help{display:none}#atc-launch nav{max-width:100%}#atc-launch button{padding:7px 9px}
#atc-launch small{font-size:10px}#atc-launch em{font-size:11px}}
</style>
<header>
 <div><small>${m.pad}  /  ${m.name}</small><b class="event"></b><em class="sub"></em></div>
 <div class="stats"><small class="layer"></small><b class="height"></b><em class="time"></em></div>
</header>
<div class="stamp"></div>
<footer>
 <div class="help"><small class="view"></small>Rozhlížení tahem nebo šipkami · H skrýt</div>
 <nav>
  <button data-key="Space" class="primary"><kbd>Mezerník</kbd>Spustit odpočet</button>
  <button data-key="KeyC"></button>
  <button data-key="KeyG"><kbd>G</kbd>Celá Země</button>
  <button data-key="Escape"><kbd>Esc</kbd>Zpět k věži</button>
 </nav>
</footer>
<div class="fade"></div>`;
  const el=name=>ui.querySelector('.'+name);
  const event=el('event'),sub=el('sub'),layer=el('layer'),height=el('height'),time=el('time'),
    view=el('view'),stamp=el('stamp'),fade=el('fade');
  const [start,change,globe]=ui.querySelectorAll('button');
  for(const button of [start,change,globe]) button.hidden=true;
  ui.querySelectorAll('button').forEach(button=>button.onclick=()=>action(button.dataset.key));
  let pointer=null;
  ui.addEventListener('pointerdown',e=>{
    if(e.target.closest('button')) return;
    pointer={id:e.pointerId,x:e.clientX,y:e.clientY};
    ui.setPointerCapture(e.pointerId);
  });
  ui.addEventListener('pointermove',e=>{
    if(pointer?.id!==e.pointerId) return;
    drag(e.clientX-pointer.x,e.clientY-pointer.y);
    pointer.x=e.clientX;pointer.y=e.clientY;
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])
    ui.addEventListener(name,e=>{if(pointer?.id===e.pointerId) pointer=null;});
  for(const key of ['mousedown','mouseup','mousemove','pointerdown','pointerup','click','touchstart','touchend','touchmove','wheel'])
    ui.addEventListener(key,e=>e.stopPropagation());
  document.body.append(ui);
  document.body.classList.add('atc-in-flight');
  signal.addEventListener('abort',()=>{
    ui.remove();
    document.body.classList.remove('atc-in-flight');
  });
  function put(node,s) { if(node.textContent!==s) node.textContent=s; }
  let lastView;
  return {
    toggle(){ui.classList.toggle('clean');},
    update(f,access,obscure){
      const lift=f.phase==='lift',seat=f.phase==='seat',disk=f.view==='disk';
      put(view,disk?'Vzdálená kamera':lift?'Nástup':f.view==='cabin'?'Kabina':'Vnější kamera');
      put(event,lift?(access<5.4?'Výjezd výtahem':'Přechod do kabiny'):seat?'Připraveno ke startu':f.event);
      put(sub,disk?'Zrychlená rotace Země':f.orbit?'Rychlost '+(m.speed/1000).toFixed(2).replace('.',',')+' km/s':m.cabin);
      put(layer,lift?'Výška výtahu':f.layer+(f.h>=100000?' · Kosmos':''));
      put(height,lift?Math.round(f.floor)+' m':f.h<1000?Math.round(f.h)+' m':(f.h/1000).toFixed(1).replace('.',',')+' km');
      put(stamp,f.phase==='countdown'?'T−'+Math.ceil(-f.t):'');
      put(time,lift||seat||f.t<0?'':'T+'+String(Math.floor(f.t/60)).padStart(2,'0')+':'+String(Math.floor(f.t%60)).padStart(2,'0'));
      start.hidden=!seat;
      change.hidden=lift;
      globe.hidden=!f.orbit || disk;
      globe.classList.toggle('primary',f.orbit);
      if(lastView!==f.view) {
        change.innerHTML='<kbd>C</kbd>'+(f.view==='cabin'?'Vnější kamera':'Kabina');
        lastView=f.view;
      }
      fade.style.opacity=obscure;
    },
  };
}
