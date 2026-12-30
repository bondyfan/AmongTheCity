import { insideHome, containsPlayer, ownedHomes, homeById } from '../homes/model.js';
import { visitingHome } from '../visits/api.js';
import { hasPremium } from '../access.js';
import { bindDecor } from './visits.js';

export function install(ctx) {
  const profile=ctx.profileKey();
  if(!profile || ctx.regionId()!=='cz' || ctx.graphicsApi!=='webgpu' || ctx.signal.aborted) return;
  let live, request, disposed=false, elapsed=0;
  const valid=()=>!disposed && !ctx.signal.aborted && ctx.profileKey()===profile &&
    ctx.graphicsApi==='webgpu' && ctx.regionId()==='cz';
  const at=home=>valid() && containsPlayer(ctx.world.interiors,ctx.player,home);
  const own=home=>insideHome()?.id===home.id && !visitingHome(home.id);
  const allowed=home=>own(home) && hasPremium() && ownedHomes().some(a=>a.id===home.id);
  function close() {
    const old=request;
    request=null;
    old?.guest?.signal.removeEventListener('abort',old.leave);
    live?.dispose();
    live=null;
  }
  async function enter(home,guest) {
    if(!home || !at(home) || (guest ? !visitingHome(home.id) || guest.signal.aborted : !allowed(home))) return false;
    close();
    const token=request={home,guest,leave:()=>{ if(token===request) close(); }};
    guest?.signal.addEventListener('abort',token.leave,{once:true});
    try {
      const {roomSession}=await import('./room.js');
      if(!guest && import.meta.env?.MODE) await import('./decor.css');
      if(token!==request) return false;
      if(!at(home) || (guest ? !visitingHome(home.id) : !allowed(home))) {
        close();
        return false;
      }
      live=roomSession(ctx,home,profile,guest?.layout,()=>at(home) && allowed(home));
      if(!live) close();
      return !!live;
    } catch(error) {
      if(token===request) {
        close();
        if(valid() && !guest) ctx.hint('Vybavení bytu není dostupné. Zkus znovu vstoupit.');
        console.warn('[decor]',error);
      }
      return false;
    }
  }
  const unbind=bindDecor({
    snapshot(home) {
      const h=request?.home;
      return h && h.id===home?.id && !request.guest && live && at(h) && allowed(h) ? live.snapshot() : null;
    },
    async visit(snapshot,{home,signal,onExit}={}) {
      const canonical=homeById(home?.id);
      if(!canonical || !signal || signal.aborted || !visitingHome(canonical.id) || !at(canonical)) return false;
      const {guestLayout}=await import('./model.js');
      const layout=guestLayout(snapshot,canonical);
      return layout ? enter(canonical,{layout,signal,onExit}) : false;
    },
  });
  const register=ctx.registerActivity?.('decor',()=>!!live?.editing());
  const start=()=>{
    const home=insideHome();
    if(home && !request?.guest && request?.home.id!==home.id) void enter(home);
  };
  const stop=()=>{ if(!request?.guest) close(); };
  const album=()=>{ if(live && !request.guest) live.refreshPhotos(); };
  window.addEventListener('atc:home-enter',start);
  window.addEventListener('atc:home-leave',stop);
  window.addEventListener('atc:album-change',album);
  start();

  function step(dt) {
    if(!live || (elapsed+=dt)<.12) return;
    elapsed=0;
    const {home,guest}=request;
    if(!at(home) || (guest ? !visitingHome(home.id) : !own(home)) || !live.check()) {
      close();
      if(guest && !guest.signal.aborted) guest.onExit?.();
    }
  }
  function dispose() {
    if(disposed) return;
    disposed=true;
    ctx.signal.removeEventListener('abort',dispose);
    window.removeEventListener('atc:home-enter',start);
    window.removeEventListener('atc:home-leave',stop);
    window.removeEventListener('atc:album-change',album);
    register?.();
    unbind();
    close();
  }
  ctx.signal.addEventListener('abort',dispose,{once:true});
  return {step,dispose};
}
