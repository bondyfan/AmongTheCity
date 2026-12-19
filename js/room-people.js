// A scheduled person keeps their own identity even when a fall releases the
// body from the walking path. A new generation is a different person.
export function sharePeople(changes,peds,cyclists) {
  function wire(sys,kind) {
    if (!sys) return;
    const key=s=>s.key+'#'+s.gen;
    sys.sharedHit=(s,hp,blow,fallen)=>{
      if (!s || blow.remote) return;
      const speed=v=>Math.max(-80,Math.min(80,Number(v)||0));
      changes.put(kind,key(s),[hp,speed(blow.vx),speed(blow.vy),speed(blow.vz),!!fallen]);
    };
    sys.sharedHealth=s=>{
      if (!changes.rows.size || s.held) return;
      const a=changes.rows.get(kind+'|'+key(s))?.[4];
      if (a?.[4]) s.held=1;
      return a?.[0];
    };
    changes.register(kind,(id,a)=>/^[-\w,./:]+#-?\d+$/.test(id) && a.length===5 &&
      Number.isFinite(a[0]) && a[0]>=0 && a[0]<=150 && typeof a[4]==='boolean' &&
      a.slice(1,4).every(v=>Number.isFinite(v) && Math.abs(v)<=80),(id,[hp,vx,vy,vz,fallen],replay)=>{
      const s=sys._pool.get(id.slice(0,id.lastIndexOf('#')));
      if (!s || key(s)!==id) return;
      const b=s.body;
      if (replay) {
        if (fallen) {
          s.held=1;
          const i=(sys.riders??sys.peds).indexOf(b);
          if (i>=0) sys._drop(i);
        } else if (b) b.hp=Math.min(b.hp,hp);
        return;
      }
      if (b && !b.dead && !b.carried) {
        const dmg=Math.max(0,(b.hp??100)-hp);
        if (dmg || fallen) sys.hurt(b,{dmg,vx,vy,vz,launch:fallen,remote:true});
      } else if (fallen) s.held=1;
    },(a,b)=>{
      const hit=a[0]<=b[0] ? a : b;
      return [hit[0],hit[1],hit[2],hit[3],a[4]||b[4]];
    });
  }
  wire(peds,'walker');
  wire(cyclists,'rider');
}
