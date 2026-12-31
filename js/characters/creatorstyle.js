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
.atc-cr-line { display:flex; align-items:center; gap:8px; min-height:46px; }
.atc-cr-line > span { width:27%; margin-right:auto; font-size:14px; color:#d5dde6; }
.atc-cr-line button, .atc-cr-view {
  color:inherit; border:1px solid #ffffff24; background:#ffffff0b; border-radius:8px; min-height:38px;
  padding:5px 12px; cursor:pointer; font:600 14px/1.2 system-ui,sans-serif; }
.atc-cr-line button { flex:1; }
.atc-cr-line button[aria-pressed=true] { color:#ffb37b; border-color:#ff974e88; background:#ff984b20; }
.atc-cr-view { position:absolute; left:14px; top:14px; background:#0d141ebd; }
.atc-cr-error { position:absolute; inset:40% 0 auto; text-align:center; }
.atc-cr-detail { display:flex; flex-wrap:wrap; gap:4px 10px; align-items:baseline; margin:9px 0 12px; }
.atc-cr-detail strong { color:#ffb37b; font-size:18px; }
.atc-cr-detail:has(.atc-cr-frank) { display:grid; grid-template-columns:1fr auto; gap:0 6px; }
:is(.fp,#atc-creator) button.atc-cr-frank { grid-column:2; grid-row:1/3; align-self:center;
  display:flex; align-items:center; gap:8px; padding:2px 12px 2px 3px; border-radius:10px;
  background:#253044; border:1px solid #ffffff36; color:#fff; cursor:pointer; font:600 14px system-ui; }
:is(.fp,#atc-creator) button.atc-cr-frank[aria-pressed=true] { border-color:#ffae72; color:#ffc496; background:#ff984b20; }
button.atc-cr-frank span { width:36px; height:40px; background:center/contain no-repeat #4b6176; border-radius:7px; }
.atc-cr-detail span, .atc-cr-note { font-size:13px; line-height:1.45; color:#c2cedb; }
.atc-cr-faces { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:7px; padding:2px 2px 6px; }
.atc-cr-faces.atc-cr-four { grid-template-columns:repeat(4,minmax(0,1fr)); gap:10px; }
.atc-cr-access { color:#ffe3cb; font:500 13px/1.45 system-ui,sans-serif; text-wrap:pretty;
  padding:9px 12px; margin:0 0 10px; border-left:3px solid #ffab6b; background:#ff984b12; border-radius:3px 8px 8px 3px; }
:is(.fp,#atc-creator) button.atc-cr-saved {
  display:block; min-height:42px; font:650 14px/1.25 system-ui,sans-serif; color:#ffe3cb;
  background:#ff984b12; border:1px solid #ff974e88; border-radius:9px; cursor:pointer; padding:6px 10px; }
:is(.fp,#atc-creator) button.atc-cr-saved { width:100%; margin-top:8px; }
:is(.fp,#atc-creator) button.atc-cr-saved[aria-pressed=true] { background:#ff984b30; border-color:#ffb37b; }
.atc-cr-step > span { display:inline-flex; align-items:center; gap:10px; }
:is(.fp,#atc-creator) button.atc-cr-premium {
  display:inline-flex; align-items:center; gap:5px; width:auto; color:#ffbd86; background:#ff984b12; border:1px solid #ff984b66;
  border-radius:8px; padding:5px 9px; min-height:32px; font:700 12px/1.2 system-ui; cursor:pointer; }
:is(.fp-field,.atc-cr-line) > button[data-field^=sex] {
  display:flex; align-items:center; justify-content:center; gap:7px; height:40px; padding:0 6px; white-space:nowrap; }
.atc-cr-women::after { color:#ffc28e; }
.atc-cr-women::after,.atc-cr-premium::before { content:''; width:10px; height:12px; background:currentColor;
  clip-path:polygon(0 100%,0 40%,15% 40%,15% 21%,25% 7%,38% 0,62% 0,75% 7%,85% 21%,85% 40%,100% 40%,100% 100%,0 100%,30% 40%,70% 40%,70% 22%,60% 13%,40% 13%,30% 22%,30% 40%,0 100%); }
.atc-cr-reverted { position:absolute; bottom:14px; left:50%; transform:translateX(-50%); pointer-events:none;
  width:max-content; max-width:min(360px,94%); z-index:2; color:#fff5e8; font:600 14px/1.4 system-ui;
  text-align:center; text-wrap:balance; background:#101a29f5; border:1px solid #ffab6b91; padding:10px 14px;
  box-shadow:0 6px 24px #0005; border-radius:12px; }
:is(.fp-stage,.atc-cr-stage):has(.atc-cr-reverted:not([hidden])) :is(small,.fp-caption,.atc-cr-hint) { visibility:hidden; }
@media (prefers-reduced-motion:no-preference) {
  .atc-cr-reverted { animation:atc-cr-return .22s ease-out; }
  @keyframes atc-cr-return { from { opacity:0; bottom:6px; } }
}
#atc-creator button:focus-visible { outline:2px solid #ffc27a; outline-offset:2px; }
.atc-cr-pager { display:flex; align-items:center; justify-content:space-between; gap:12px; margin:4px 0 10px; }
.atc-cr-pager span { font-size:14px; font-variant-numeric:tabular-nums; color:#d5dde6; }
:is(.fp,#atc-creator) .atc-cr-pager button {
  width:clamp(54px,24%,96px); min-height:38px; padding:0 12px; border:1px solid #ffffff36;
  background:#ffffff0d; color:inherit; border-radius:12px; font:22px/1 system-ui; cursor:pointer;
}
:is(.fp,#atc-creator) .atc-cr-pager button:hover { background:#ffffff24; }
:is(.fp,#atc-creator) .atc-cr-faces button.atc-cr-opt { background-color:#334459; background-position:center top;
  background-repeat:no-repeat; background-size:auto calc(100% - 18px);
  aspect-ratio: 5 / 7; width:100%; min-width:0; }
.fp .fp-fields:has(.atc-cr-faces) .fp-field { min-height:46px; }
.fp .fp-fields:has(.atc-cr-faces) .atc-cr-detail { margin:5px 0 8px; }
.fp .fp-fields .atc-cr-note { margin:3px 0 0; }
#atc-creator [hidden], .fp [hidden] { display:none !important; }
.atc-cr-step { position:relative; margin:4px 0 12px; padding:0 0 11px; display:flex; gap:8px;
  justify-content:space-between; align-items:center; font:750 19px/1.3 system-ui; letter-spacing:-.025em; outline:none; }
.atc-cr-step small { color:#ffb982; font:650 13px/1 system-ui; letter-spacing:.06em; }
.atc-cr-step::before,.atc-cr-step::after { position:absolute; content:''; left:0; bottom:0; height:3px; border-radius:4px; }
.atc-cr-step::before { width:100%; background:#ffffff1a; }
.atc-cr-step::after { width:33.33%; background:linear-gradient(90deg,#ffbd80,#ff8953); }
[data-step="1"] > .atc-cr-step::after { width:66.67%; }
[data-step="2"] > .atc-cr-step::after { width:100%; }
.fp-fields:has(.atc-cr-faces) .fp-field { border:0; }
.atc-cr-card:has(.atc-face) .atc-cr-sub { display:none; }
.atc-cr-card:has(.atc-face) .atc-cr-title { margin-bottom:10px; }
:is(.fp,#atc-creator) .atc-face button {
  min-height:38px; padding:6px 10px; cursor:pointer; font:600 14px/1.2 system-ui,sans-serif;
  background:#ffffff0b; border:1px solid #ffffff24; border-radius:8px; color:inherit; }
:is(.fp,#atc-creator) .atc-face button:is([aria-pressed=true],[aria-current],:hover,:focus-visible) {
  color:#ffc18e; border-color:#ff974e88; background:#ff984b20; }
.atc-face-row { display:flex; align-items:center; gap:12px; padding:4px 0; }
.atc-face > .atc-face-row button { flex:1; }
.atc-face-nav { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:5px; padding:8px 0;
  position:sticky; top:0; z-index:2; background:#111525; border-bottom:1px solid #ffffff1a; }
.fp .atc-face-nav { background:#0d141e; }
.fp .fp-scroll:has(.atc-face-nav) { padding-top:0; }
.fp .fp-fields[data-step="1"] .atc-cr-step { margin-top:14px; }
:is(.fp,#atc-creator) .atc-face-nav button { font-size:12px; min-height:32px; border-radius:16px; padding:4px 1px; }
.atc-face-group { margin:16px 0 6px; color:#ffb982; font:700 16px/1.3 system-ui; scroll-margin-top:106px; outline:none; }
.atc-face .atc-cr-note { font-size:12px; margin:6px 0 10px; }
.atc-measures { display:grid; gap:18px; padding:6px 0 12px; }
.atc-face.atc-measures label { font-size:16px; font-weight:700; }
.atc-measures output { font-size:18px; }
.atc-face.atc-measures input[type=range] { height:38px; }
.atc-measure-scale { display:flex; justify-content:space-between; color:#bac7d5; font:500 12px system-ui; }
.atc-face-list .atc-face-row { border-top:1px solid #ffffff16; padding:7px 0; }
.atc-face label { display:block; min-width:0; flex:1; font:500 14px/1.2 system-ui,sans-serif; }
.atc-face output { float:right; color:#ffbd86; font-variant-numeric:tabular-nums; }
.atc-face input[type=range] { display:block; width:100%; margin:0; height:26px; accent-color:#ffac70; cursor:pointer;
  touch-action:pan-y; scroll-margin-block:110px 20px; appearance:none;
  background:linear-gradient(to right,#ffaf74 var(--level),#ffffff29 var(--level)) center / 100% 4px no-repeat; }
.atc-face input[type=range]::-webkit-slider-thumb { appearance:none; width:16px; height:16px;
  border-radius:50%; border:3px solid #ffab6b; background:#fff0dd; box-shadow:0 2px 6px #0006; }
.atc-face input[type=range]:disabled { opacity:.5; cursor:default; }
.atc-face input[type=range]:focus-visible { outline:1px solid #ffc695; outline-offset:2px; border-radius:6px; }
:is(.fp,#atc-creator) .atc-face-list button { width:88px; padding:4px; font-size:12px; }
.atc-cr-list,.fp-scroll { scrollbar-width:thin; scrollbar-color:#a6b0bd66 transparent; overscroll-behavior:contain; }
@media (max-height:520px) { .atc-face-nav { position:static; } .atc-face-group { scroll-margin-top:8px; } }
.atc-cr-opt span { position:absolute; inset:auto 0 0; background:#0b1528b8;
  font:650 11px/18px system-ui,sans-serif; text-align:center; color:#fff; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.atc-cr-opt[aria-pressed=true] span { color:#ffcb98; background:#392419; }
.atc-cr-opt { appearance: none; position: relative; padding: 0; cursor: pointer; overflow: hidden;
  border-radius: 12px; border: 2px solid rgba(255,255,255,0.12); background: #1b1e38 center / cover no-repeat;
  transition: transform 0.12s ease, border-color 0.12s ease, box-shadow 0.12s ease; }
.atc-face .atc-age { font-weight:700; font-size:16px; margin:4px 0 10px; }
.atc-age output { font-size:17px; }
.atc-cr-locked { filter:grayscale(1); }
.atc-cr-locked::before { content:''; position:absolute; inset:0; background:#0b152749; }
.atc-cr-locked::after { content:''; position:absolute; top:3px; right:3px; width:17px; height:17px;
  border-radius:50%; background:#151922df center/11px no-repeat url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20'%3E%3Cpath d='M6 9V6a4 4 0 018 0v3' fill='none' stroke='white' stroke-width='2'/%3E%3Crect x='3' y='8' width='14' height='10' rx='2' fill='white'/%3E%3C/svg%3E"); }
.atc-cr-opt:hover { transform: translateY(-2px); border-color: rgba(255,255,255,0.35); }
.atc-cr-opt[aria-pressed="true"] { border-color: #ffb067; box-shadow: 0 0 0 3px rgba(255,170,90,0.28); }
.atc-cr-opt:focus-visible { outline: 2px solid #ffc27a; outline-offset: 2px; }
.atc-cr-foot { min-height:48px; flex: none; display: flex; gap: 10px; margin-top: 16px; }
.atc-cr-foot .atc-menu-btn { margin: 0; animation: none; }
.atc-cr-foot .atc-cr-quiet { flex: 0 0 auto; width: auto; padding: 15px 16px; font-size: 15px; font-weight: 600; }
/* a low window (a laptop with the dock up): tighter, so nothing needs scrolling */
@media (max-height: 860px) {
  .atc-cr-side { padding-top: 12px; padding-bottom: 12px; }
  .atc-cr-card { padding: 16px 18px 12px; }
  .atc-cr-title { font-size: 24px; }
  .atc-cr-sub { margin-bottom: 8px; font-size: 12.5px; }
  .atc-cr-foot { margin-top: 12px; }
  .atc-cr-foot .atc-menu-btn { padding-top: 11px; padding-bottom: 11px; }
}
@media (max-width: 820px) and (orientation:portrait) {
  #atc-creator { flex-direction: column; }
  .atc-cr-stage { flex: 0 0 38%; }
  .atc-cr-side { flex: 1 1 auto; padding: 0 12px 12px; justify-content: flex-start; min-height: 0; }
  .atc-cr-title { font-size: 24px; }
  .atc-cr-hint { display:none; }
  .atc-cr-foot .atc-menu-btn { padding:9px; font-size:14px; min-width:0; }
}
@media (max-width: 820px), (max-height:520px) {
  .atc-cr-foot { gap:6px; margin-top:8px; }
  .atc-cr-foot .atc-menu-btn { padding:8px; font-size:14px; letter-spacing:0; min-height:48px; min-width:0; }
  .atc-cr-card { padding:12px; }
  .atc-cr-kicker,.atc-cr-hint { display:none; }
  .atc-cr-title { font-size:20px; }
  .atc-cr-access { padding:7px 9px; font-size:12px; }
  .atc-cr-step { font-size:17px; margin-bottom:8px; }
  .atc-cr-reverted { bottom:7px; padding:6px 9px; font-size:12px; }
}
@media (max-height:520px) and (orientation:landscape) {
  .atc-cr-side { flex:0 0 clamp(314px,55%,460px); padding:6px 10px; }
  .atc-cr-card .atc-cr-title { display:none; }
  .atc-cr-view { top:6px; left:6px; font-size:12px; padding:5px; }
}
`;
