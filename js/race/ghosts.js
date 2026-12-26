import { playbackRows, poseAt } from './timing.js';

export function sameRun(a,b) {
  return !!a && !!b && (a===b || (!!a.id && a.id===b.id));
}

// Replay data lives independently of Three's visibility and distance culling.
// Keep the two sampled poses for the map, labels, models and chase camera.
export function ghostField(name,rival) {
  const friend=rival && track(rival,false);
  let own;
  function track(run,personal) {
    return {run,personal,name:personal ? name : run.name,rows:playbackRows(run.trace)};
  }
  return (ms,best,showPersonal)=>{
    const active=[];
    if (friend && !sameRun(rival,best)) active.push(friend);
    if (showPersonal && best) {
      if (own?.run!==best) own=track(best,true);
      active.push(own);
    }
    return sampleLive(active,ms);
  };
}

function sampleLive(active,ms) {
  for (let i=active.length-1;i>=0;i--) {
    const ghost=active[i];
    if (ms>=ghost.run.ms) active.splice(i,1);
    else ghost.pose=poseAt(ghost.rows,ms);
  }
  return active;
}

// Hand off the running physics clock, including its fractional millisecond.
// The player's finish and the set of runs they raced are now immutable.
export function spectate(ghosts,clock,finishMs) {
  const active=ghosts.slice();
  let current=active[0], ms=finishMs;
  return {
    active,
    get current(){ return current; },
    get ms(){ return ms; },
    switchView() {
      if (active.length>1) current=active.find(g=>g!==current);
    },
    advance(dt) {
      ms=clock.advance(dt);
      sampleLive(active,ms);
      if (!active.includes(current)) current=active[0];
    }
  };
}
