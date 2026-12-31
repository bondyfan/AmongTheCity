import { FINISH } from '../../../server-city/races/course.js';
import { city } from '../../heist-route.js';
import { PAVEMENT } from '../kuba/route.js';
import { trainPending } from '../organizer-bet.js';
import { STATION_DROPOFF } from '../station-meet.js';
import { memories, progress } from './chapters.js';
import { start as cars } from './m2/drive/site.js';
import { LOOKOUT } from './m5/layout.js';
import { HIDEOUT } from './m5/site.js';
import { SERVICE } from './m6/site.js';
import { ramp } from './m9/road.js';

const garage = { x:city.door.x, z:city.door.z-1.6, label:'Vaškova garáž · Na Staré poště' };
const starts = new Map([
  [1, { ...PAVEMENT, label:'Kuba · Palác Pardubice' }],
  [2, { ...STATION_DROPOFF, label:'Kuba · hlavní nádraží v Pardubicích' }],
  [4, { x:FINISH.x, z:FINISH.z, label:'Kuba u dodávky · Lidl na Dubině' }],
  [5, { ...LOOKOUT, label:'Kuba u haly · Černá za Bory' }],
  [6, HIDEOUT],
  [7, SERVICE],
  ['7A', garage], ['7B', garage], ['garage', garage],
  [8, { x:154, z:-75.15, label:'Vašek · hlavní nádraží v Pardubicích' }],
  [9, { ...ramp(5.2), label:'Mercedes 017 · západní výjezd na Černém Mostě' }],
]);

// Directions must also work before the cast has streamed in. In particular,
// a saved train leg has a fixed destination even when the player is elsewhere.
export function storyStart(ctx,n) {
  const { next } = ctx.state;
  const p = n === 2 && (next.transfer === 'drive' || next.trainReturn) ? cars : starts.get(n);
  return p && { x:p.x, z:p.z, label:p.label };
}

export function nextStory(ctx) {
  const { state } = ctx;
  if (state.kuba?.outcome !== 'delivered') return null;
  if (trainPending(state) || (state.next.trainReturn && ['life','station'].includes(ctx.phase))) return 2;
  // The organizer runs his own encounter in the station phase.
  if (ctx.phase !== 'life') return null;
  const { through } = progress(state);
  if (through === 7) {
    const past = memories(state);
    if (past.required) return ['7A','7B','garage'][past.completed];
  }
  return through < 9 ? through+1 : null;
}
