// One clock for the pressure pulse and the light at the tailpipe. Accumulate
// heat under load, then let a small charge escape on an interruption. Only
// draw random numbers at edges, so a recorded drive replays frame for frame.
export function makeAfterfire(rotary) {
  return {
    rotary, seed:rotary ? 2039 : 5331,
    heat:0, pedal:0, rpm:0, gear:0, cut:false, wait:0, gap:0, pending:null,
    id:0, cause:null, pulse:0, strength:0, age:1, duration:0, phase:0,
  };
}

function roll(a) {
  a.seed=(Math.imul(a.seed,1664525)+1013904223)>>>0;
  return a.seed/4294967296;
}

export function stepAfterfire(d, dt, pedal) {
  const a=d.afterfire;
  const rpm=d.rpm/d.B.redline;
  const lifted=a.pedal>.49 && pedal<.16;
  const shift=d.gear>a.gear;
  const cut=d.cut && !a.cut;
  const high=Math.max(a.rpm,rpm);
  const loaded=Math.max(a.pedal,pedal);
  a.pulse=0;
  a.age+=dt;
  a.wait-=dt;
  a.gap-=dt;
  a.pedal=pedal;
  a.rpm=rpm;
  a.gear=d.gear;
  a.cut=d.cut;
  const burn=pedal*Math.max(0,Math.min(1,(rpm-.38)*2));
  a.heat+=(burn-a.heat)*(1-Math.exp(-dt/(burn>a.heat ? .27 : .65)));

  // Keep the lift audible even after a fast series of limiter cuts, but
  // never superimpose two bursts. A slow shift in traffic leaves no flame.
  if (!a.pending && a.age>.14 && a.heat>.19 && loaded>.49 && high>.68) {
    const cause=lifted ? 'lift' : shift && high>.76 ? 'shift'
      : cut && a.gap<=0 && high>.93 && pedal>.66 ? 'cut' : null;
    if (cause) {
      const chance=lifted ? .97 : shift ? .83 : a.rotary ? .46 : .34;
      if (roll(a)<chance) {
        const fill=(.58+.42*a.heat)*Math.min(high,1);
        const strength=(lifted ? 1 : shift ? .9 : .8)*fill*(.83+.28*roll(a));
        a.pending={cause,strength};
        a.wait=.021+.032*roll(a);
      }
    }
  }
  if (!a.pending || a.wait>0) return;
  const {cause,strength}=a.pending;
  a.pending=null;
  a.id++;
  a.cause=cause;
  a.pulse=a.strength=strength;
  a.age=0;
  a.phase=roll(a)*6.283;
  a.duration=(a.rotary ? .082 : .057)+.035*strength+.024*roll(a);
  a.gap=(a.rotary ? .39 : .57)+roll(a)*.58;
  a.heat*=.73;
}
