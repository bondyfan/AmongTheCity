// Look up the current model on repair. It may have been rebuilt, or the tile
// may have left the scene entirely since the impact.
export function installInteriorRepairs(sim) {
  const {world,windows,visit:{ledger}}=sim;
  const repairs=world?.repairs;
  if (!repairs) return;
  const windowReset=key=>{
    const [building,part]=key.split(':'), id=Number(building);
    windows.repair(id,/^\d+$/.test(part)?Number(part):part,
      sim.models.get(id)??world.stores?.recs?.get(id));
  };
  repairs.bind('window',windowReset);
  windows.onDamage=(id,part,hits,pos)=>{
    const key=id+':'+part;
    repairs.track('window',key,{x:pos.x,z:pos.z},()=>windowReset(key));
  };

  function reset(key) {
    const [addr,id]=key.split(':');
    let h;
    for (const m of sim.models.values()) if (m.house?.key===addr) { h=m.house;break; }
    const state=h?.state??ledger.get(addr);
    if (id.startsWith('V')) {
      if (h) for (const c of h.cabs.values()) if (c.id===id) c.disabled=false;
    } else {
      if (state?.[id]?.hp<100) delete state[id];
      if (h) {
        const d=h.floor?.doors.find(d=>d.id===id);
        if (d) { h.moves.delete(d);h.swings.delete(d); }
      }
    }
    if (h) { h.refresh();h.relight?.(); }
  }
  repairs.bind('fixture',reset);
  repairs.bind('lift',reset);
  ledger.damaged=(house,d,time)=>{
    const {cx:x,cz:z}=house.p.fr;
    const key=house.key+':'+d.id;
    const kind=d.id.startsWith('V')?'lift':'fixture';
    repairs.track(kind,key,{x,z},()=>reset(key),time && {x,z,born:time.born,away:time.away});
  };
}
