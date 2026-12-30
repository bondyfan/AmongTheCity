export { railDestinations } from './destinations.js';

// One live world. In-place races and returns to the menu dispose it.
let owner = null;
export function bindJourney(controller) {
  owner?.dispose();
  owner = controller;
  return () => {
    if (owner === controller) owner = null;
    controller.dispose();
  };
}

/** @returns {Promise<boolean>} True only after a checked arrival. */
export async function requestTrip(selection) {
  if (!owner || !selection) return false;
  try { return await owner.request(selection); }
  catch { return false; }
}
