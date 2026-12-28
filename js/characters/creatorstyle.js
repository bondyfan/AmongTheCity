// ---- creatorstyle.js: the character creator's stylesheet ----------------------
// The creator borrows the menu's card, pill and buttons (js/menustyle.js) and
// adds only its own layout: a stage on the left, the choices on the right.

export const CREATOR_CSS = `
#atc-creator {
  /* above the boot cover (40) and every panel (60): it opens over either */
  position: fixed; inset: 0; z-index: 70; overflow: hidden; color: #f3eee6;
  font-family: 'Avenir Next','Segoe UI',system-ui,-apple-system,sans-serif;
  background: radial-gradient(ellipse 90% 80% at 32% 55%, #2a2f55 0%, #14172e 45%, #080914 100%);
  display: flex; align-items: stretch; justify-content: center;
  opacity: 0; transition: opacity 0.35s ease;
  user-select: none; -webkit-user-select: none;
}
#atc-creator.atc-cr-in { opacity: 1; }
#atc-creator.atc-cr-modal { background: rgba(6,7,18,0.82); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); }
.atc-cr-stage { position: relative; flex: 1 1 52%; min-width: 0;
  background:radial-gradient(ellipse 20% 2.5% at 50% 92%,#030511a6,transparent),
    radial-gradient(ellipse at 50% 38%,#48526388,transparent 71%); }
.atc-cr-stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; cursor: grab; touch-action: none; }
.atc-cr-stage canvas:active { cursor: grabbing; }
.atc-cr-hint { position: absolute; left: 0; right: 0; bottom: 18px; text-align: center; font-size: 12px;
  letter-spacing: 1.5px; text-transform: uppercase; color: #c9b9a4; opacity: 0.7; pointer-events: none; }
.atc-cr-side { flex: 0 1 470px; display: flex; flex-direction: column; justify-content: center; padding: 22px 26px 22px 6px; box-sizing: border-box; min-width: 0; }
.atc-cr-card { width: 100%; max-height: 100%; box-sizing: border-box; padding: 22px 22px 16px; text-align: left;
  display: flex; flex-direction: column; min-height: 0;
  background: rgba(14,16,34,0.6); border: 1px solid rgba(255,255,255,0.13); border-radius: 20px;
  backdrop-filter: blur(16px) saturate(140%); -webkit-backdrop-filter: blur(16px) saturate(140%);
  box-shadow: 0 30px 80px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.08); }
.atc-cr-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; margin: 0 -6px; padding: 0 6px 4px; }
.atc-cr-kicker { font-size: 11px; letter-spacing: 4px; text-transform: uppercase; color: #ffcf96; margin: 0 0 6px 2px; }
.atc-cr-title { margin: 0 0 4px; font-size: 30px; font-weight: 800; letter-spacing: 1px; color: #fff6e8; }
.atc-cr-sub { margin: 0 0 16px; font-size: 13.5px; line-height: 1.45; color: #cfc4b6; }
.atc-cr-label { display: block; font-size: 11px; letter-spacing: 2.5px; text-transform: uppercase; color: #c9b9a4; margin: 14px 0 7px 4px; }
.atc-cr-tabs, .atc-cr-line { display:flex; align-items:center; gap:8px; }
.atc-cr-tabs { margin:2px 0 10px; }
.atc-cr-tabs button { flex:1; }
.atc-cr-line { min-height:46px; }
.atc-cr-line > span { width:27%; margin-right:auto; font-size:14px; color:#d5dde6; }
.atc-cr-line > strong { flex:1; text-align:center; font-size:14px; }
.atc-cr-line button:not(.atc-cr-tone), .atc-cr-view, #atc-creator .atc-cr-tabs button {
  color:inherit; border:1px solid #ffffff24; background:#ffffff0b; border-radius:8px; min-height:38px;
  padding:5px 12px; cursor:pointer; font:600 14px/1.2 system-ui,sans-serif; }
.atc-cr-line button:not(.atc-cr-tone,.atc-cr-arrow) { flex:1; }
.atc-cr-line button.atc-cr-arrow { width:40px; font-size:22px; }
.atc-cr-line button:disabled { opacity:.35; cursor:default; }
.atc-cr-line button[aria-pressed=true]:not(.atc-cr-tone), #atc-creator .atc-cr-tabs button[aria-pressed=true] {
  color:#ffb37b; border-color:#ff974e88; background:#ff984b20; }
.atc-cr-view { position:absolute; left:14px; top:14px; background:#0d141ebd; }
.atc-cr-error { position:absolute; inset:40% 0 auto; text-align:center; }
.atc-cr-tone { appearance: none; width: 38px; height: 38px; border-radius: 50%; cursor: pointer; padding: 0; background:var(--tone);
  border: 2px solid rgba(255,255,255,0.2); box-shadow: inset 0 -6px 10px rgba(0,0,0,0.18); transition: transform 0.12s ease, border-color 0.12s ease; }
.atc-cr-tone:hover { transform: scale(1.08); }
.atc-cr-tone[aria-pressed="true"] { border-color: #ffc27a; box-shadow: 0 0 0 3px rgba(255,180,100,0.3), inset 0 -6px 10px rgba(0,0,0,0.18); }
.atc-cr-detail { display:flex; flex-wrap:wrap; gap:4px 10px; align-items:baseline; margin:9px 0 12px; }
.atc-cr-detail strong { color:#ffb37b; font-size:18px; }
.atc-cr-detail:has(.atc-cr-frank) { display:grid; grid-template-columns:1fr auto; gap:0 6px; }
:is(.fp,#atc-creator) button.atc-cr-frank { grid-column:2; grid-row:1/3; align-self:center;
  display:flex; align-items:center; gap:8px; padding:2px 12px 2px 3px; border-radius:10px;
  background:#253044; border:1px solid #ffffff36; color:#fff; cursor:pointer; font:600 14px system-ui; }
:is(.fp,#atc-creator) button.atc-cr-frank[aria-pressed=true] { border-color:#ffae72; color:#ffc496; background:#ff984b20; }
button.atc-cr-frank span { width:36px; height:40px; background:center/cover #172131; border-radius:7px; }
.atc-cr-detail span, .atc-cr-note { font-size:13px; line-height:1.45; color:#c2cedb; }
.atc-cr-faces { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:7px; padding:2px 2px 6px; }
.atc-cr-pager { display:flex; align-items:center; justify-content:space-between; gap:12px; margin:4px 0 10px; }
.atc-cr-pager span { font-size:14px; font-variant-numeric:tabular-nums; color:#d5dde6; }
:is(.fp,#atc-creator) .atc-cr-pager button {
  width:clamp(54px,24%,96px); min-height:38px; padding:0 12px; border:1px solid #ffffff36;
  background:#ffffff0d; color:inherit; border-radius:12px; font:22px/1 system-ui; cursor:pointer;
}
:is(.fp,#atc-creator) .atc-cr-pager button:hover { background:#ffffff24; }
:is(.fp,#atc-creator) .atc-cr-faces button.atc-cr-opt { background-color:#28374b; background-position:center;
  background-repeat:no-repeat; background-size:cover;
  aspect-ratio: 3 / 4; width:100%; min-width:0; }
.fp .fp-fields:has(.atc-cr-faces) .fp-field { min-height:46px; }
.fp .fp-fields:has(.atc-cr-faces) .atc-cr-detail { margin:5px 0 8px; }
.fp .fp-fields .atc-cr-note { margin:3px 0 0; }
:is(.fp,#atc-creator) button.atc-face-edit, :is(.fp,#atc-creator) .atc-face button, .atc-face select {
  min-height:38px; padding:6px 12px; cursor:pointer; font:600 14px/1.2 system-ui,sans-serif;
  background:#ffffff0b; border:1px solid #ffffff24; border-radius:8px; color:inherit; }
:is(.fp,#atc-creator) button.atc-face-edit, :is(.fp,#atc-creator) .atc-face button[aria-pressed=true] {
  color:#ffc18e; border-color:#ff974e88; background:#ff984b20; }
button.atc-face-edit { width:100%; margin:6px 0; }
.atc-face select { width:100%; color-scheme:dark; background:#22283a; margin:4px 0 8px; font-size:16px; }
.atc-face-row { display:flex; align-items:center; gap:12px; padding:4px 0; }
.atc-face-row strong { margin-left:auto; color:#ffb37b; }
.atc-face > .atc-face-row:nth-child(3) button { flex:1; }
.atc-cr-card:has(.atc-face) .atc-cr-random { display:none; }
.atc-face .atc-cr-note { font-size:12px; margin:6px 0 10px; }
.atc-face-list .atc-face-row { border-top:1px solid #ffffff16; padding:8px 0; }
.atc-face label { display:block; min-width:0; flex:1; font:500 14px/1.2 system-ui,sans-serif; }
.atc-face output { float:right; color:#ffbd86; font-variant-numeric:tabular-nums; }
.atc-face input[type=range] { display:block; width:100%; margin:0; height:26px; accent-color:#ffac70; cursor:pointer; touch-action:pan-y; }
:is(.fp,#atc-creator) .atc-face-list button { width:88px; padding:4px; font-size:12px; }
.atc-cr-opt span { position:absolute; inset:auto 0 0; background:linear-gradient(transparent,#070913e6 50%);
  font:600 11px/1.2 system-ui,sans-serif; text-align:center; padding:13px 0 5px; color:#fff; }
.atc-cr-grid .atc-cr-opt[style] span { display:none; }
.atc-cr-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); gap: 8px; }
.atc-cr-opt { appearance: none; position: relative; padding: 0; cursor: pointer; overflow: hidden; aspect-ratio: 3 / 4;
  border-radius: 12px; border: 2px solid rgba(255,255,255,0.12); background: #1b1e38 center / cover no-repeat;
  transition: transform 0.12s ease, border-color 0.12s ease, box-shadow 0.12s ease; }
.atc-cr-opt:hover { transform: translateY(-2px); border-color: rgba(255,255,255,0.35); }
.atc-cr-opt[aria-pressed="true"] { border-color: #ffb067; box-shadow: 0 0 0 3px rgba(255,170,90,0.28); }
.atc-cr-opt:focus-visible, .atc-cr-tone:focus-visible { outline: 2px solid #ffc27a; outline-offset: 2px; }
.atc-cr-foot { flex: none; display: flex; gap: 10px; margin-top: 16px; }
.atc-cr-foot .atc-menu-btn { margin: 0; animation: none; }
.atc-cr-foot .atc-cr-quiet { flex: 0 0 auto; width: auto; padding: 15px 16px; font-size: 15px; font-weight: 600; }
/* a low window (a laptop with the dock up): tighter, so nothing needs scrolling */
@media (max-height: 860px) {
  .atc-cr-side { padding-top: 12px; padding-bottom: 12px; }
  .atc-cr-card { padding: 16px 18px 12px; }
  .atc-cr-title { font-size: 24px; }
  .atc-cr-sub { margin-bottom: 8px; font-size: 12.5px; }
  .atc-cr-label { margin: 9px 0 5px 4px; }
  .atc-cr-grid { grid-template-columns: repeat(auto-fill, minmax(54px, 1fr)); gap: 6px; }
  .atc-cr-tone { width: 30px; height: 30px; }
  .atc-cr-foot { margin-top: 12px; }
  .atc-cr-foot .atc-menu-btn { padding-top: 11px; padding-bottom: 11px; }
}
@media (max-width: 820px) {
  #atc-creator { flex-direction: column; }
  .atc-cr-stage { flex: 0 0 38%; }
  .atc-cr-side { flex: 1 1 auto; padding: 0 12px 12px; justify-content: flex-start; min-height: 0; }
  .atc-cr-title { font-size: 24px; }
  .atc-cr-hint { display:none; }
  .atc-cr-foot .atc-menu-btn { padding:9px; font-size:14px; min-width:0; }
}
`;
