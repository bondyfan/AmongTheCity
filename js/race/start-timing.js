// The starter owns wall time only until GO. The first physics tick, the
// rival's clock and the ticket still belong to play.js.
export const INTRO_MS=2400;
export function startTiming() {
  let previous, intro, epoch, beat;
  function reset(film) {
    previous=epoch=null;
    intro=film ? INTRO_MS : 0;
    beat=null;
  }
  function frame(now,ready,paused) {
    if (paused) {
      // A hidden mobile tab may get no more frames until it is visible.
      previous=epoch=null;
      beat=null;
      return null;
    }
    if (previous!==null) intro=Math.max(0,intro-Math.min(120,now-previous));
    previous=now;
    if (intro || !ready) return {intro,beat:null,remaining:3000};
    epoch ??= now;
    // Keep an absolute deadline through ordinary dropped frames. On a
    // severe stall give the next cue its own second, never fire a backlog
    // or unlock the car before the last second in chase view.
    const expected=beat===null ? 3 : beat-1;
    const due=epoch+(3-expected)*1000;
    if (now>due+200) epoch+=now-due;
    // Subtract the timestamps first. (epoch + 3000) - epoch can be
    // 3000.0000000000005, which would produce a spurious fourth cue.
    const remaining=Math.max(0,3000-Math.max(0,now-epoch));
    const next=Math.ceil(remaining/1000);
    const changed=next!==beat;
    beat=next;
    return {intro,beat,remaining,changed};
  }
  return {reset,frame};
}
