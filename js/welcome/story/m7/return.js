import { city } from '../../../heist-route.js';
import { garageVisit } from './garage.js';

export const start = { ...city.garage, label:'Vaškova garáž · Na Staré poště' };

export function mount(ctx,mission) {
  return garageVisit(ctx,mission,{ returning:true });
}
