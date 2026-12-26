// The starter owns time only until GO. The first physics tick, the
// rival's clock and the ticket still belong to play.js.
export const INTRO_MS=2400;
const STALL=.22;

// currentTime is the render head, often ahead of what the player hears.
// Project the last device timestamp to this game frame, without going past
// the rendered samples. During startup Safari may only expose latency.
export function outputSeconds(ctx,now) {
  const stamp=ctx.getOutputTimestamp?.();
  const age=now-stamp?.performanceTime;
  if (stamp?.contextTime>0 && age>=-100 && age<250) {
    return Math.min(ctx.currentTime,stamp.contextTime+age/1000);
  }
  return ctx.currentTime-(ctx.baseLatency || 0)-(ctx.outputLatency || 0);
}

// A duel cannot restart its countdown locally. Schedule sound against the
// device's audible clock but unlock only when the server deadline is reached.
export function duelTiming(sound) {
  let beat,next=3,go;
  return (now,left,ctx,film)=>{
    const ms=Math.max(0,left);
    if (ctx && ms<=INTRO_MS+3200) {
      const t=ctx.currentTime;
      const deadline=outputSeconds(ctx,now)+ms/1000;
      if (go==null || Math.abs(deadline-go)>.12 && next>0) {
        if (go!=null) sound.stop();
        go=deadline;
        const lead=Math.max(0,Math.min(3+INTRO_MS/1000,go-t-.015));
        if (lead>.5) sound.begin(go-lead,lead);
      }
      while (next>=0 && go-next<=t+.13) {
        const at=go-next;
        if (at>=t-.12) sound.cue(next,Math.max(t,at));
        next--;
      }
      sound.through(ms===0 ? null : t+STALL);
    }
    const intro=ms>3000 && film ? Math.min(INTRO_MS,ms-3000) : 0;
    const value=ms>3000 ? null : Math.ceil(ms/1000);
    const changed=value!==null && value!==beat;
    beat=value;
    return {intro,remaining:Math.min(ms,3000),beat,changed};
  };
}

export function startTiming(sound) {
  let previous, intro, epoch, beat, run;
  function clear() {
    previous=epoch=beat=run=null;
    sound?.stop();
  }
  function reset(film) {
    clear();
    intro=film ? INTRO_MS : 0;
  }
  function view(remaining) {
    const next=Math.ceil(remaining/1000);
    const changed=next!==beat;
    beat=next;
    return {intro,beat,remaining,changed};
  }
  function synced(now,ctx) {
    const t=ctx.currentTime;
    // A long task can outlive the audio thread's short lookahead. Cancel
    // everything and re-cue from three, never catch up by firing a backlog.
    // Once the device has rendered the shot, it must never be fired twice.
    if (run) {
      const missed=run.next>=0 && t>=run.go-run.next;
      const stalled=now-previous>STALL*1000 || t-run.last>STALL;
      if (missed || (stalled && (run.next>=0 || t<run.go))) {
        clear();
        if (intro) intro=INTRO_MS;
      } else if (stalled) {
        // The cap already left the renderer before JS could unlock driving.
        // Resume at the end of the audible prefix, without a second shot.
        sound.resume?.(Math.max(0,run.last+STALL-run.go));
      }
    }
    previous=now;
    if (!run) {
      const lead=3+intro/1000;
      const at=Math.ceil((t+.065)*ctx.sampleRate)/ctx.sampleRate;
      run={go:at+lead,next:3,last:t,heard:-Infinity};
      sound.begin(at,lead);
    }
    const horizon=Math.min(.12,Math.max(.035,(t-run.last)*1.5+.008));
    run.last=t;
    // Only the imminent word is armed. The pistol, the final word and the
    // cheer use a much shorter horizon and the exact same sample as Speed.
    const until=run.go-t;
    if (run.next>=0 && until-run.next<=(run.next ? .12 : horizon)) {
      sound.cue(run.next,run.go-run.next);
      run.next--;
    }
    run.heard=Math.max(run.heard,outputSeconds(ctx,now));
    const ms=Math.max(0,(run.go-run.heard)*1000);
    // Keep the music on a short leash even between rendering the gun and
    // hearing it on a high-latency device. Only GO removes the limit.
    sound.through(ms===0 ? null : run.next<0 ? t+STALL : Math.min(run.go,t+STALL));
    intro=Math.min(intro,Math.max(0,ms-3000));
    if (ms>3000) return {intro,beat:null,remaining:3000};
    return view(ms);
  }
  function frame(now,ready,paused,ctx) {
    if (paused) {
      clear();
      if (intro) intro=INTRO_MS;
      return null;
    }
    if (!ready && sound) {
      if (run) clear();
      return {intro,beat:null,remaining:3000};
    }
    if (ctx) return synced(now,ctx);
    // Silent fallback for browsers without Web Audio. Keep retries short.
    if (previous!==null) intro=Math.max(0,intro-Math.min(120,now-previous));
    previous=now;
    if (intro || !ready) return {intro,beat:null,remaining:3000};
    epoch ??= now;
    const expected=beat===null ? 3 : beat-1;
    const due=epoch+(3-expected)*1000;
    if (now>due+200) epoch+=now-due;
    return view(Math.max(0,3000-Math.max(0,now-epoch)));
  }
  return {reset,frame};
}
