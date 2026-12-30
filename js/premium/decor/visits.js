let current;

export function bindDecor(adapter) {
  current=adapter;
  return ()=>{ if(current===adapter) current=null; };
}

export function hostSnapshot(home) {
  return current?.snapshot(home) ?? null;
}

export async function enterGuest(snapshot,options) {
  return current?.visit(snapshot,options) ?? false;
}
