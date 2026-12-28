import { PRICE, kc } from '../prices.js';
import { WALK } from '../config.js';
import { atButcher } from '../stores/butcher/street.js';
import { ANIMALS } from '../wildlife/species.js';

function price({species,scale}) {
  if (typeof species!=='string' || !Object.hasOwn(PRICE.job.hunt,species) ||
      !Number.isFinite(scale) || scale<.8 || scale>1.2) return 0;
  return Math.round(PRICE.job.hunt[species]*scale**3);
}

// Check the pavement up to the outside of the door. A nearby building
// corner or an interior wall can be in the same entrance rectangle.
function clearDoor(world,player,{door,nx,nz}) {
  const {x,z}=player.pos,y=player.y+1;
  const dx=door[0]+nx*WALK.radius-x,dz=door[1]+nz*WALK.radius-z;
  const steps=Math.ceil(Math.hypot(dx,dz)/.16);
  for (let i=1;i<=steps;i++) {
    const px=x+dx*i/steps,pz=z+dz*i/steps;
    if (world.solidAt?.(px,y,pz) || world.buildingHitAt?.(px,y,pz)) return false;
  }
  return true;
}

// enterUnit keeps the player's street position at the door. Only the
// visit's camera moves inside, so both positions must be valid.
function counter({world,player,game,pickupVisit}) {
  if (!pickupVisit || !player?.pos || !Number.isFinite(player.y) || player.inCar || player.ragdoll || player.bike ||
      player.boarding || player.exiting || player.vault || player.grounded===false ||
      game?.car || game?.jet || game?.heli || (game?.mode && game.mode!=='play')) return;
  const room=pickupVisit.scene?.userData?.interiorVisit?.pickup;
  const pos=pickupVisit.camera?.position;
  if (!room?.layout || !pos || room.group?.parent!==pickupVisit.scene) return;
  const {deskZ,edge}=room.layout;
  if (!(Math.abs(pos.x)<=edge-WALK.radius && pos.z>deskZ+.5 && pos.z<=deskZ+1.55)) return;
  const unit=atButcher(world?.interiors,player);
  if (unit && room.group.name==='Butcher / '+unit.name && clearDoor(world,player,unit.e)) return unit.e;
}

export function createHuntSale() {
  // Territory IDs can be reused by new animals. The same model travels
  // from the ground to the shoulder, through a car and back to the shoulder.
  const sold=new WeakSet();
  let busy=false,disposed=false;
  function offer(ctx) {
    const {held,wallet}=ctx;
    if (disposed || busy || !held?.root || typeof held.root!=='object' || sold.has(held.root)) return null;
    const desk=counter(ctx);
    if (!desk) return null;
    const amount=price(held);
    if (!amount) return null;
    const {species,root}=held, name=ANIMALS[species].name, total=kc(amount);
    const visit=ctx.pickupVisit;
    return {
      label:'Prodat · '+name+' · '+total,
      run() {
        if (disposed || busy || sold.has(root) || ctx.held!==held || held.root!==root || ctx.pickupVisit!==visit ||
            held.species!==species || price(held)!==amount || counter(ctx)!==desk) return false;
        busy=true;
        let pending=true;
        try {
          const ok=ctx.sell(held,()=>{
            if (!pending || !wallet.canEarn(amount)) return false;
            pending=false;
            wallet.earn(amount,'výkup zvěře');
            sold.add(root);
            return true;
          });
          if (ok) ctx.notify(name+' · Vyplaceno '+total);
          else if (!wallet.canEarn(amount)) ctx.notify('V peněžence není místo na celou částku.');
          return ok;
        } finally {
          pending=false;
          busy=false;
        }
      },
    };
  }
  return {update(){},offer,dispose(){ disposed=true; }};
}
