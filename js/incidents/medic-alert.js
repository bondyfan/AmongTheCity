// One local game per tab. The medical service owns attribution. In particular
// a casualty near the player is never enough to identify an attacker.
const pending = [];

export function reportMedicAttack({ x, z, byPlayer, fatal, victim }) {
  if (byPlayer !== true || !Number.isFinite(x) || !Number.isFinite(z)) return;
  pending.push({ x, z, fatal: !!fatal, victim });
}

// actorSource.hurt calls onHurt inside Combat.bullet. Its ordinary crime
// callback immediately follows with the very same actor, before it can move.
// Join the two reports here so a later witness cannot start a second search.
export function linkMedicReport(x, z, victim) {
  if (!pending.length || !victim) return false;
  const alert = pending.at(-1);
  if (alert.victim) return alert.victim === victim;
  if (!victim.medic || alert.x !== x || alert.z !== z) return false;
  alert.victim = victim;
  return true;
}

export function takeMedicAlerts() {
  return pending.length ? pending.splice(0) : null;
}

export function clearMedicAlerts() {
  pending.length = 0;
}
