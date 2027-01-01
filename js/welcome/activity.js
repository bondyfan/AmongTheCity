import { anyPanelOpen } from '../panel.js';

// M and the Maps app both lift the phone before showing the full map.
// Only that animation is part of the map. A regular phone screen still pauses.
export function phoneBusy({ phone }) {
  return phone?.isOpen && !phone.openingMap;
}

export function storyPanelOpen(ctx) {
  // The unanswered call owns the panel. Keep its campaign clock ticking
  // until pickup or the missed-call deadline, even with the handset up.
  if (ctx.phone?.isOpen && ctx.phone.screen?.ringing)
    return !!ctx.worldMap?.open || !!document.getElementById('atc-set')?.classList.contains('atc-open');
  if (phoneBusy(ctx) || (anyPanelOpen() && !ctx.phone?.openingMap)) return true;
  if (ctx.worldMap?.open || ctx.phone?.openingMap)
    return !!document.getElementById('atc-set')?.classList.contains('atc-open');
  return !!document.body.dataset.panelOpen;
}

// Actors use ctx.active. Player actions also need the controls back.
export function canInteract(ctx) {
  return ctx.active && !ctx.worldMap?.open && (!ctx.phone?.isOpen || !!ctx.phone.screen?.ringing);
}
