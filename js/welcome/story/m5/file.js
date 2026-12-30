// Copies of the paper props stay legible on a phone. Keep the nav hint,
// subtitles, camera and movement controls usable while reading.
export function file(plate,free) {
  const panel=document.createElement('aside');
  panel.setAttribute('aria-label','Doklady z haly');
  panel.style.cssText=`
    position:fixed; z-index:21; box-sizing:border-box; top:16%;
    left:max(2.6vw,env(safe-area-inset-left)); transform:rotate(-1.6deg);
    color:#1e2b34; background:#f6f0dd; box-shadow:1px 9px 28px #0009;
    width:min(88vw,max(252px,63dvh),420px); padding:clamp(7px,1.5dvh,16px);
    pointer-events:none; font:600 clamp(12px,min(2.8dvh,4vw),18px)/1.44 system-ui;
    text-align:left; border-radius:2px; text-shadow:none;`;
  const events=new AbortController();
  const pointers=new Set();
  let elapsed=0, image, kind;
  function hide() {
    pointers.clear();
    panel.remove();
    kind=image=null;
  }
  const listen=(name,fn)=>window.addEventListener(name,fn,{capture:true,signal:events.signal});
  function outside(e) {
    const b=panel.getBoundingClientRect();
    return e.clientX<b.left || e.clientX>b.right || e.clientY<b.top || e.clientY>b.bottom;
  }
  listen('keydown',e=>{ if(e.key==='Escape') hide(); });
  listen('pointerdown',e=>{
    if (kind && !panel.hidden && outside(e)) pointers.add(e.pointerId);
  });
  listen('pointercancel',e=>pointers.delete(e.pointerId));
  listen('pointerup',e=>{ if(pointers.delete(e.pointerId) && outside(e)) hide(); });
  free.push(()=>{events.abort();hide();});
  function row(text,style='') {
    const line=document.createElement('div');
    line.textContent=text;
    line.style.cssText=style;
    panel.append(line);
  }
  const heading='font-weight:900;letter-spacing:.045em;font-size:1.16em;border-bottom:2px solid;margin-bottom:.3em';
  const ink='color:#a32222;font-weight:800;background:#ffdd7877';
  const print='font:600 .94em/1.65 ui-monospace,monospace;white-space:pre';
  return {
    show(name) {
      hide();
      if (!name) return;
      elapsed=0;
      kind=name;
      panel.replaceChildren();
      if(name==='plates') {
        row('DUBINA  /  STARTOVNÍ LISTINA',heading);
        row('SPZ             VŮZ        VÝBĚR',print);
        row('5E6 1383        GOLF       ✓',print);
        row(plate+'        BMW 3      ✓',print+';'+ink);
        row('5E4 2078        OCTAVIA    ✓',print);
        row('Jen označená auta. Odvoz po závodě.', 'margin-top:.6em;font-style:italic');
        row('Technický průkaz  ·  '+plate,ink);
      } else if(name==='drivers') {
        row('ŘIDIČI',heading);
        row('01   KUBA         7•• ••• 126',print+';text-decoration:line-through');
        row('02   DUBINA       6•• ••• 402',print+';'+ink);
        row('Náhrada za Kubu','font:italic 700 1.28em/1.6 Georgia,serif;color:#a32222');
        row('Číslo končící na 402 je tvoje. Pod seznamem leží fotka lícem dolů.','font-size:.87em;margin-top:.7em');
      } else {
        image=document.createElement('img');
        image.src=new URL('./photo.webp',import.meta.url).href;
        image.alt='Stříbrný Mercedes se štítkem 017 před modrými vraty. Ve skle se odráží muž s kufříkem.';
        image.style.cssText='display:block;width:100%;aspect-ratio:1.6';
        panel.append(image);
        row('017   /   Na Staré poště','font:italic 700 1.15em/1.55 Georgia,serif');
      }
      document.body.append(panel);
    },
    pause(paused) {
      if (panel.hidden!==paused) panel.hidden=paused;
      if (paused) pointers.clear();
    },
    tick(dt) {
      if (kind!=='photo') return;
      const before=elapsed;
      elapsed+=dt;
      if(before<4.2 && elapsed>=4.2) image.src=new URL('./detail.webp',import.meta.url).href;
    },
  };
}
