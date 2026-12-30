import { takeStrap, returnStrap } from '../stores/tie-downs.js';

// The game does not save wildlife rigs. Persist the number of kits they
// hold alongside the existing bag, in the very same write as each change.
// A failed final save or interrupted game can then be recovered next time.
const accounts=new WeakMap();
export function withCargoKits(store) {
  const account={tied:0,pending:0};
  const wrapped={
    ...store,
    getItem(key) {
      const raw=store.getItem(key);
      const n=JSON.parse(raw ?? '{}')?.tiedKits;
      account.pending=account.tied=Number.isSafeInteger(n) && n>0 ? n : 0;
      return raw;
    },
    setItem(key,value) {
      const raw=account.tied ? JSON.stringify({...JSON.parse(value),tiedKits:account.tied}) : value;
      store.setItem(key,raw);
    },
  };
  accounts.set(wrapped,account);
  return wrapped;
}

export function changeTie(bag,tighten) {
  const account=accounts.get(bag?.store);
  const delta=tighten?1:-1;
  let ok=false;
  if(account) account.tied+=delta;
  try {
    ok=tighten ? takeStrap(bag) : returnStrap(bag);
    return ok;
  } finally {
    if(account && !ok) account.tied-=delta;
  }
}

// A full bag leaves recovery pending. Tying a new load frees one slot.
export function recoverKits(bag) {
  const account=accounts.get(bag?.store);
  while(account?.pending && changeTie(bag,false)) account.pending--;
}
