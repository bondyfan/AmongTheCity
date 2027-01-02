import { WORLD_CSS } from './settings-world-style.js';

// ---- Settings panel: its stylesheet ----
// Split out of js/settings.js (like js/menustyle.js from js/menu.js) so the
// panel's behaviour stays one readable file. Injected once by initSettings().
// All styling namespaced atc- so nothing collides with the game's own stylesheet. Colors
// follow the city HUD (slate blue) but the shapes (rounded opt rows, 2-col grid, ✕ in a
// bordered square) mirror the Woods settings panel players are used to.
export const SETTINGS_CSS = `
.atc-vote[open] {
  display: grid; place-items: center; padding: 14px; box-sizing: border-box;
  width: 100%; height: 100%; max-width: none; max-height: none;
  border: none; margin: 0; background: transparent;
}
.atc-vote::backdrop { background: rgba(5, 10, 20, .64); }
.atc-vote strong { display: block; color: #ffbf6a; font-size: 22px; margin-top: 9px; }
.atc-vote button { min-height: 40px; }
.atc-vote .atc-pn-body { font-size: 15px; padding-top: 18px; user-select: text; }
.atc-vote .atc-pn-sub { font-variant-numeric: tabular-nums; }
#atc-set [hidden] { display: none !important; }
/* ---- tabs ---- */
.atc-set-tabs {
  display: flex; gap: 4px; padding: 0 14px; border-bottom: 1px solid #2a3550;
}
.atc-set-tab {
  appearance: none; cursor: pointer; background: none; border: 0;
  border-bottom: 2px solid transparent; margin-bottom: -1px;
  padding: 9px 12px; font: 600 13px system-ui, sans-serif; color: #8ea3c0;
}
.atc-set-tab:hover { color: #cfe0f5; }
.atc-set-tab.on { color: #ffb454; border-bottom-color: #ffb454; }
.atc-set-page { display: none; }
.atc-set-page.on { display: block; }
#atc-dev-day { display: grid; gap: 9px; margin-bottom: 14px; }
#atc-dev-day .day-heading, #atc-dev-day .day-footer, #atc-dev-day .day-fields {
  display: flex; align-items: center; gap: 8px;
}
#atc-dev-day h3 { margin: 0 auto 0 0; opacity: 1; }
#atc-dev-day time { color: #ffbf6a; font: bold 22px ui-monospace, monospace; }
#atc-dev-day .day-status { color: #b7c8df; font-size: 13px; }
#atc-dev-day[data-mode="paused"] .day-status { color: #ffbf6a; }
#atc-dev-day .day-controls { flex-wrap: wrap; gap: 8px; cursor: default; }
#atc-dev-day .day-fields { margin-right: auto; font-weight: bold; }
#atc-dev-day .day-fields select { font: 600 16px ui-monospace, monospace; }
#atc-dev-day .atc-set-act { font-weight: bold; min-height: 32px; white-space: nowrap; }
#atc-dev-day button:disabled { opacity: .5; cursor: default; }
#atc-dev-day .day-controls button:first-of-type:not(:disabled),
#atc-dev-day[data-mode="shared"] .day-controls button {
  color: #111a27; background: #ffb454; border-color: #ffb454;
}
#atc-dev-day .atc-set-note { margin: 0 auto 0 2px; opacity: .8; }
@media (max-width: 500px) {
  #atc-dev-day .day-fields { width: 100%; justify-content: center; }
  #atc-dev-day .day-controls button { flex: 1; }
  #atc-dev-day .day-heading, #atc-dev-day .day-footer { flex-wrap: wrap; }
}
/* the dev page's live pose readout */
#atc-dev-pose {
  font: 500 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace;
  color: #cfe0f5; background: #0f1725; border: 1px solid #2a3550;
  border-radius: 8px; padding: 9px 11px; white-space: pre; margin-bottom: 8px;
}
#atc-dev-copy {
  width: 100%; cursor: pointer; margin-bottom: 12px;
  font: 600 12.5px system-ui, sans-serif; color: #0b111b; background: #ffb454;
  border: 0; border-radius: 7px; padding: 8px;
}
#atc-dev-copy:active { transform: translateY(1px); }
#atc-dev-copy.ok { background: #7fd18a; }
#atc-gear {
  /* The gear and the fullscreen control move down together for wanted stars. */
  position: fixed; top: 96px; right: 12px; z-index: 20; pointer-events: auto;
  width: 38px; height: 38px; font-size: 19px; line-height: 1; cursor: pointer;
  background: rgba(12,16,24,0.72); color: #e8ecf4;
  border: 1px solid rgba(140,170,220,0.3); border-radius: 10px;
}
html:not(.mobile) body:has(#hud:not(.hidden) #wanted:not(.hidden)) #atc-gear {
  top: calc(118px + env(safe-area-inset-top));
}
#atc-gear:hover { background: rgba(38,48,74,0.85); }
#atc-set {
  position: fixed; top: 50%; left: 50%; transform: translate(-50%,-50%);
  width: min(640px, 94vw); max-height: 84vh; z-index: 40; display: none;
  flex-direction: column; color: #e8ecf4;
  font-family: 'Trebuchet MS','Segoe UI',sans-serif;
  background: linear-gradient(#1b2230, #131926);
  border: 2px solid #3d4f74; border-radius: 16px;
  box-shadow: 0 20px 60px rgba(0,0,0,0.6);
}
#atc-set.atc-open { display: flex; }
.atc-set-backdrop { display: none; position: fixed; inset: 0; z-index: 39; background: rgba(3,8,15,.36); }
#atc-set.atc-open + .atc-set-backdrop { display: block; pointer-events: auto; }
#atc-set select:disabled { opacity: .63; cursor: default; }
.atc-set-head {
  display: flex; align-items: center; padding: 14px 20px;
  border-bottom: 1px solid rgba(255,255,255,0.12);
}
.atc-set-head h2 { font-size: 20px; letter-spacing: 1px; margin: 0; }
.atc-set-close {
  margin-left: auto; width: 32px; height: 32px; border-radius: 8px; cursor: pointer;
  background: none; border: 1px solid rgba(255,255,255,0.3); color: inherit; font-size: 16px;
}
.atc-set-close:hover { background: rgba(255,255,255,0.1); }
.atc-set-body { padding: 12px 20px 18px; overflow-y: auto; overscroll-behavior: contain; }
.atc-set-h3 {
  font-size: 13px; letter-spacing: 2px; text-transform: uppercase; opacity: 0.7;
  margin: 12px 0 8px;
}
.atc-set-grid { display: grid; grid-template-columns: repeat(2, minmax(0,1fr)); gap: 10px; }
.atc-set-page[data-tab="gfx"] .atc-set-grid { gap: 8px; }
.atc-set-grid > .atc-set-h3 {
  display: flex; grid-column: 1 / -1; align-items: center; gap: 12px;
  margin: 10px 2px 2px; color: #ffbf78; opacity: 1; font-size: 12px; letter-spacing: 1.4px;
}
.atc-set-grid > .atc-set-h3::after { content: ''; flex: 1; height: 1px; background: #39475d; }
.atc-set-scale { grid-column: 1 / -1; margin: 0 2px; color: #bacade; font-size: 13px; line-height: 1.4; }
.atc-set-page[data-tab="gfx"] .atc-opt { gap: 7px; padding: 8px 11px; }
.atc-set-page[data-tab="gfx"] .atc-opt:first-child {
  grid-column: 1 / -1; background: #263248; border-color: #445675; padding-block: 12px;
}
#atc-quality-status { color: #ffcd8e; }
.atc-three-row, #atc-three-reload { grid-column: 1 / -1; }
#atc-three-reload { min-height: 38px; color: #ffcd8e; border-color: #ffb454; }
.atc-set-page[data-tab="gfx"] select { max-width: 57%; padding-inline: 5px; }
.atc-set-page[data-tab="gfx"] input { flex-shrink: 0; }
.atc-set-grid .atc-opt:has(select:disabled) { opacity: .63; cursor: default; }
.atc-set-grid .atc-opt:focus-within { border-color: #ffb454; }
.atc-set-grid .atc-opt:has(select:disabled) select { opacity: 1; }
.atc-set-ultra { grid-column: 1 / -1; margin: 0 2px; padding-left: 10px;
  border-left: 2px solid #ffb454; color: #cfe0f5; font-size: 13px; line-height: 1.45; }
.atc-opt {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 10px 13px; border-radius: 10px; cursor: pointer;
  background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.12);
}
.atc-opt:hover { border-color: rgba(140,170,220,0.55); }
.atc-opt-label { font-weight: bold; font-size: 13.5px; }
.atc-opt-label output { opacity: 0.7; font-weight: normal; margin-left: 6px; }
.atc-opt select {
  background: rgba(0,0,0,0.35); color: inherit; border: 1px solid rgba(255,255,255,0.25);
  border-radius: 7px; padding: 4px 8px; font-size: 13px; cursor: pointer;
}
.atc-set-act {
  background: rgba(127,168,232,0.18); color: inherit; border: 1px solid rgba(140,170,220,0.55);
  border-radius: 7px; padding: 5px 12px; font: inherit; font-size: 13px; cursor: pointer;
}
.atc-set-act:hover { background: rgba(127,168,232,0.3); }
.atc-opt input[type="checkbox"] { width: 20px; height: 20px; margin: 0; cursor: pointer;
  accent-color: #7fa8e8; }
.atc-opt input[type="range"] { width: 120px; accent-color: #7fa8e8; cursor: pointer; }
.atc-set-note { font-size: 12px; opacity: 0.6; margin: 14px 2px 0; line-height: 1.5; }
@media (max-width: 560px) {
  .atc-set-grid { grid-template-columns: minmax(0, 1fr); }
  .atc-set-body { padding: 10px 12px 14px; }
  .atc-set-head { padding: 8px 12px; }
  .atc-set-tabs { flex: 0 0 auto; padding-inline: 5px; gap: 0; overflow-x: auto; }
  .atc-set-tab { padding: 9px clamp(4px,1.3vw,7px); white-space: nowrap; font-size: clamp(11px,3.55vw,13px); flex: 1; }
  .atc-set-page[data-tab="gfx"] .atc-opt { padding: 6px 9px; }
  .atc-set-page[data-tab="gfx"] select { flex-shrink: 0; min-height: 32px; }
}
@media (max-height: 390px) {
  .atc-set-head { padding-block: 4px; }
  .atc-set-tab { padding-block: 6px; }
  #atc-set { max-height: 94vh; }
}
.atc-camp { grid-template-columns: 1fr; }
.atc-camp-card { display: flex; align-items: center; justify-content: space-between; gap: 14px; cursor: default; }
.atc-camp-card small { display: block; opacity: 0.75; font-size: 12px; margin-top: 3px; }
.atc-camp-card .atc-camp-state { opacity: 0.9; }
.atc-camp-card .atc-camp-run { color: #ffd46c; white-space: nowrap; }
@media (max-height: 540px) {
  #atc-set:has([data-tab="world"].on) .atc-set-body { padding: 8px 12px 12px; }
  #atc-set .atc-set-head { padding-block: 4px; }
}
/* In a short landscape window, navigation and window actions share one line. */
@media (min-width: 561px) and (max-height: 380px) {
  #atc-set .atc-set-head { padding: 3px 8px; min-height: 45px; }
  .atc-set-head h2, .atc-set-head .atc-fullscreen span { position: absolute; clip-path: inset(50%); width: 1px; overflow: hidden; }
  .atc-set-head .atc-fullscreen { padding: 0; }
  .atc-set-tabs { position: absolute; inset: 0 94px auto 0; padding: 0 8px; height: 44px; overflow-x: auto; }
  .atc-set-tab { padding-inline: 9px; white-space: nowrap; margin: 0; }
  #atc-set:has([data-tab="world"].on) .atc-set-body { padding: 5px 10px 8px; }
}
${WORLD_CSS}
`;
