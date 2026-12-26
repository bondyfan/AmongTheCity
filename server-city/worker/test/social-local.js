// Test entry point only. Run both production handlers in a single local
// runtime, with the private binding pointing at this temporary RaceBoard.
import game from '../src/index.js';
import races from '../../races/index.js';
export { CoopRoom, PlayerProfile, SocialHub } from '../src/index.js';
export { RaceBoard } from '../../races/index.js';
export default {
  fetch(req,env) {
    const url = new URL(req.url);
    if (url.hostname !== '127.0.0.1' || env.TEST_ROOMS !== '1') return new Response(null,{status:403});
    return url.pathname.startsWith('/dubina-v1/') ? races.fetch(req,{BOARDS:env.RACES}) : game.fetch(req,env);
  },
};
