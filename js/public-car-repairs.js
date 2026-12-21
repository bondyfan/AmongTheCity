import { carId } from './room-cars.js';
import { straighten } from './garage.js';

// One repair for the whole public vehicle, including all its individual panes.
// Never keep the streamed car or its mesh alive just to remember an impact.
export class PublicCarRepairs {
  constructor(repairs,vehicles) {
    this.repairs=repairs;
    this.vehicles=vehicles;
    this.records=new Map();
    repairs.bind('parts',id=>this.reset(id));
    repairs.bind('pane',null,key=>['parts',key.slice(0,key.lastIndexOf('/'))]);
  }
  hit(c) {
    const id=carId(c);
    if (!id) return;
    const time=this.repairs.stamp(c);
    this.attach(c,id,time);
    this.repairs.track('parts',id,time,()=>this.reset(id),time);
    return time;
  }
  attach(c,id,time) {
    let record=this.records.get(id);
    if (!record) this.records.set(id,record={});
    c.repairRecord=record;
    record.time=time;
    record.damage=c.damage;
  }
  // Also catch changes from impact sources that only write a damage scalar.
  update(now) {
    if (now<this.next) return;
    this.next=now+200;
    for (const c of this.vehicles.cars) {
      if (!(c.damage || c.panes || c.brokenLamps || c.flatTyres)) continue;
      const id=carId(c);
      if (!id) continue;
      let time=this.repairs.timing('parts',id);
      const record=this.records.get(id);
      if (!time || (record?.time===time && record.damage<c.damage)) time=this.hit(c);
      else this.attach(c,id,time);
      time.x=c.x;
      time.z=c.z;
    }
  }
  reset(id) {
    const record=this.records.get(id);
    if (record) record.fixed=true;
    this.records.delete(id);
    const changes=this.repairs.changes;
    if (changes) for (const [kind,key] of changes.rows.values()) {
      if (kind==='pane' && key.startsWith(id+'/')) changes.retire(kind,key);
    }
    for (const c of this.vehicles.cars) if (carId(c)===id) {
      straighten(c);
      delete c.repairRecord;
    }
  }
}
