import { GOODS } from '../../stores/catalog.js';

const food=GOODS.filter(g=>!g.equipment && g.keep!==false);
const put=(map,key,n)=>n ? map.set(key,n) : map.delete(key);

// The bag itself is already scoped to a character. Keep the extra mode
// distinction from profileKey, and only use keys the free save can retain.
export function pantry(bag,home,profile) {
  if(!bag?.store || !bag.pantry || !profile || !/^[a-zA-Z0-9_-]{1,37}$/.test(home.id)) return null;
  const prefix='pantry_'+(profile.split(':')[1]==='relaxed'?'r':'s')+'_'+home.id+'_';
  const count=id=>bag.pantry.get(prefix+id) ?? 0;
  const carried=id=>bag.items.get(id) ?? 0;
  return {
    list() {
      return food.map(({id,name})=>({id,name,carried:carried(id),stored:count(id)}))
        .filter(row=>row.stored || row.carried);
    },
    transfer(id,deposit) {
      if(bag.changing || !food.some(g=>g.id===id) || (prefix+id).length>64) return false;
      const n=carried(id), m=count(id), d=deposit ? 1 : -1;
      if(deposit ? n<=0 || m>=99 || bag.pantry.size>=440 && !m : m<=0 || bag.full(id)) return false;
      const change=(x,y)=>{put(bag.items,id,x);put(bag.pantry,prefix+id,y);};
      change(n-d,m+d);
      if(bag.save()) return true;
      change(n,m);
      return false;
    },
  };
}
