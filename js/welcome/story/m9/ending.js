import { climate } from '../../../climate.js';
import { region } from '../../../regions.js';
import { devTimeMode, overrideSky, overrideTod, skyTod, tod } from '../../../worldclock.js';
import { lines } from './dialogue.js';

// Do not take over the opening film's global input lock. In particular
// the mobile menu and the phone's cancel action must remain accessible.
export function shotHud() {
  if (!globalThis.document?.head) return;
  const style=document.createElement('style');
  document.head.append(style);
  let state;
  return {
    show(next) {
      if (state===next) return;
      state=next;
      style.textContent=next==='film' ? `
        #hud :is(#speedo,#radio,#action-hint,#fuel,#car-name,#car-model,#hud-help,
          #status-hud,#minimap,#minimap-map,#place-hud,#nav-hud,#car-damage),
        .car-camera-hint,.atc-fullscreen {visibility:hidden!important}
        body>.kb-subtitle {bottom:max(7vh,env(safe-area-inset-bottom));max-width:min(86vw,760px)}
        body>.kb-objective {background:#081722a6;border:0}
      `:next==='choice'?'.car-camera-hint,#hud #action-hint{visibility:hidden!important}':'';
    },
    close(){style.remove();},
  };
}

// Current declination and longitude, including winter. Respect an existing
// scripted, shared or developer clock and never change persistent time.
export function morning() {
  if (devTimeMode() !== 'auto') return;
  const s=climate.solar;
  const rise=s ? s.noon-Math.acos(Math.max(-1,Math.min(1,-s.sl*s.sd/(s.cl*s.cd))))*12/Math.PI
    : region().sun.rise;
  const time=(rise+.17)/24;
  overrideTod(time);
  overrideSky(time);
  return () => {
    if (skyTod()===time) overrideSky(null);
    if (tod()===time) overrideTod(null);
  };
}

// Non-interactive title and incoming voice memo, below the phone menu.
export function card() {
  let root, last;
  function show(which) {
    if (which===last || typeof document==='undefined') return;
    last=which;
    root?.remove();
    if (!which) return;
    root=document.createElement('div');
    root.setAttribute('role','status');
    const memo=which==='message';
    const title=document.createElement('strong'), detail=document.createElement('span');
    const [label,body]={
      message:['Nová zpráva  /  Pořadatel',lines.message[1]],
      journey:['Pardubice','O hodinu později'],
      end:['PRAHA NEČEKÁ','Poslední sázka'],
    }[which];
    title.textContent=label;
    detail.textContent=body;
    root.style.cssText='pointer-events:none;position:fixed;z-index:24;color:#fff;display:grid;align-content:center;gap:8px;font-family:system-ui;'+
      (memo?'top:max(12vh,36px);left:50%;transform:translateX(-50%);width:min(380px,78vw);padding:16px;background:#0e2029ed;border-left:4px solid #45eac3;border-radius:8px':
       'inset:0;text-align:center;background:#08151cee');
    title.style.cssText=memo?'font-size:14px;color:#67f8d3':'font-size:clamp(28px,6vw,82px);letter-spacing:.055em;font-style:italic';
    detail.style.cssText=memo?'font-size:16px':'font-size:clamp(13px,1.8vw,22px);letter-spacing:.17em;text-transform:uppercase;color:#7ceacf';
    root.append(title,detail);
    document.body.append(root);
  }
  return {
    show,
    hide(hidden) {
      if (root) root.style.visibility=hidden?'hidden':'visible';
    },
    close(){ root?.remove(); },
  };
}
