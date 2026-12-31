import { city } from '../../../heist-route.js';
import { garageVisit } from './garage.js';
import { resources } from './shared.js';
import { shutters } from './scenes.js';

export const start = { ...city.garage, label:'Vaškova garáž · Na Staré poště' };

export function stage(ctx) {
  const street = resources();
  let owned = true;
  try {
    const raise = shutters(ctx,street.own);
    return {
      at:{x:city.door.x,z:city.door.z-1.6},
      take() { owned = false; return {raise,street}; },
      dispose() { if (owned) street.clear(); },
    };
  } catch (error) {
    street.clear();
    throw error;
  }
}

export function mount(ctx,mission) {
  return garageVisit(ctx,mission,{ returning:true });
}
