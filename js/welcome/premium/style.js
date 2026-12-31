export const PREMIUM_CSS = `
dialog.atc-premium {
  --gold:#ffb472; --line:#ffffff20; --muted:#b3c1d0; --room:clamp(16px,2.1vw,26px);
  --gap:10px; --edge:12px;
  position:fixed; inset:0; width:100%; height:100%; height:100dvh;
  max-width:none; max-height:none; margin:0; border:0;
  padding:max(var(--edge),env(safe-area-inset-top)) max(var(--edge),env(safe-area-inset-right))
    max(var(--edge),env(safe-area-inset-bottom)) max(var(--edge),env(safe-area-inset-left));
  background:transparent; color:#fff9f3; font:500 15px/1.45 system-ui,sans-serif;
  overscroll-behavior:contain; overflow:hidden; -webkit-text-size-adjust:100%;
}
.atc-premium::backdrop { background:#040912ce; }
.atc-premium[open] { display:flex; align-items:center; justify-content:center; }
.atc-premium [hidden] { display:none !important; }
.atc-premium .premium-card {
  width:min(970px,100%); max-height:100%; display:flex; flex-direction:column;
  border-radius:20px; border:1px solid #ffffff38; background:#101923;
  box-shadow:0 24px 80px #0009; overflow:auto; overscroll-behavior:contain;
}
.atc-premium header {
  flex:none; display:grid; grid-template-columns:1fr auto; align-items:center; gap:8px;
  border-bottom:1px solid var(--line); padding:16px var(--room) 0;
  background:linear-gradient(120deg,#46312b70,transparent 58%);
}
.atc-premium h2 { display:flex; gap:10px; align-items:center; font-size:32px; font-weight:850; letter-spacing:-.05em; }
.atc-premium h2 svg { width:46px; color:var(--gold); }
.atc-premium .premium-reader { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
.atc-premium button {
  display:inline-flex; align-items:center; justify-content:center; gap:8px; min-height:44px;
  min-width:44px; padding:7px; background:#ffffff0b; border:1px solid #ffffff26;
  border-radius:10px; color:inherit; font:650 14px/1.25 system-ui,sans-serif;
  cursor:pointer; touch-action:manipulation; user-select:none; -webkit-user-select:none;
}
.atc-premium button:hover { background:#ffffff18; }
.atc-premium button:focus-visible, .atc-premium .premium-picker:focus-within {
  outline:3px solid var(--gold); outline-offset:-3px;
}
.atc-premium button svg, .atc-premium .premium-picker svg { width:20px; flex:none; }
.atc-premium .premium-back { padding-inline:14px; }
.atc-premium .premium-preview { min-height:200px; display:flex; flex-direction:column; }
.atc-premium .premium-topics {
  grid-column:1/-1; display:grid; grid-template-columns:repeat(5,minmax(0,1fr));
}
.atc-premium .premium-topic {
  border:none; background:none; border-radius:6px 6px 0 0; min-height:50px;
  font-size:16px; color:var(--muted);
}
.atc-premium .premium-topic small { font-size:12px; font-weight:550; }
.atc-premium .premium-topic[aria-pressed=true] {
  color:var(--gold); box-shadow:inset 0 -3px var(--gold);
  background:linear-gradient(transparent,#ffb47212);
}
.atc-premium .premium-body {
  display:grid; grid-template-columns:36% minmax(0,1fr); gap:var(--room);
  height:clamp(360px,60dvh,445px); min-height:0; padding:var(--room);
}
.atc-premium :is(.premium-list,.premium-detail) {
  min-height:0; overflow:auto; overscroll-behavior:contain; touch-action:pan-y;
  scrollbar-width:thin; scrollbar-color:#807263 #101923;
}
.atc-premium .premium-list {
  display:grid; grid-auto-rows:minmax(min-content,1fr); gap:var(--gap);
}
.atc-premium .premium-benefit {
  justify-content:flex-start; text-align:left; font-size:16px; letter-spacing:-.015em;
  padding:7px 14px; gap:14px; border-color:#ffffff12; min-height:56px;
}
.atc-premium .premium-benefit small {
  display:block; font-size:13px; font-weight:500; margin-top:3px;
  color:var(--muted); letter-spacing:0;
}
.atc-premium .premium-benefit svg:first-child { width:24px; color:#bcd3ec; }
.atc-premium .premium-benefit svg:last-child { margin-left:auto; opacity:.5; }
.atc-premium .premium-benefit[aria-pressed=true] {
  color:#fff7ed; background:linear-gradient(105deg,#51382a,#2c2625); border-color:var(--gold);
}
.atc-premium .premium-benefit[aria-pressed=true] :is(svg,small) { color:var(--gold); opacity:1; }
.atc-premium .premium-detail {
  display:grid; grid-template-rows:minmax(112px,1fr) auto; grid-template-columns:minmax(0,1fr);
}
.atc-premium .premium-art {
  grid-area:1/1; min-height:0; border-radius:14px; overflow:hidden; background:#243047;
}
.atc-premium .premium-art svg { width:100%; height:100%; display:block; }
.atc-premium .premium-navigation {
  grid-area:1/1; z-index:1; display:flex; align-items:flex-end; gap:6px;
  justify-content:flex-end; padding:12px; pointer-events:none; border-radius:14px;
  background:linear-gradient(transparent 65%,#0c102556);
}
.atc-premium .premium-navigation > * { pointer-events:auto; background:#0a1023df; border:1px solid #ffffff40; }
.atc-premium .premium-navigation > *:hover { background:#253246; }
.atc-premium .premium-navigation button { border-radius:50%; }
.atc-premium .premium-prev svg { transform:rotate(180deg); }
.atc-premium .premium-picker {
  position:relative; display:flex; align-items:center; gap:6px; min-height:44px;
  padding:5px 8px 5px 14px; margin-right:auto; border-radius:24px; font-size:14px;
  font-weight:700; font-variant-numeric:tabular-nums;
}
.atc-premium .premium-picker svg { transform:rotate(90deg); }
.atc-premium select {
  position:absolute; inset:0; width:100%; height:100%; cursor:pointer; opacity:0;
  font:500 16px system-ui,sans-serif;
}
.atc-premium p { color:#d5dde5; user-select:text; -webkit-user-select:text; text-wrap:pretty; }
.atc-premium h3 { font-weight:800; font-size:29px; line-height:1.2; letter-spacing:-.04em; margin:16px 0 6px; }
.atc-premium .premium-description { font-size:16px; }
.atc-premium .premium-description p { min-height:2.9em; }
.atc-premium .premium-copy {
  flex:none; display:grid; align-items:center; grid-template-columns:1fr auto; column-gap:var(--room);
  padding:18px var(--room); border-top:1px solid var(--line); background:#0d141e;
}
.atc-premium .premium-free { font-size:14px; color:var(--muted); }
.atc-premium .premium-free strong { display:block; font-size:15px; color:white; margin-bottom:2px; }
.atc-premium .premium-prices { display:flex; gap:20px; align-items:center; color:var(--muted); white-space:nowrap; }
.atc-premium .premium-prices strong {
  margin-right:2px; color:#fff6e8; font-size:30px; line-height:1.2; letter-spacing:-.04em;
}
.atc-premium .premium-status { grid-column:1/-1; text-align:right; color:var(--gold); margin-top:8px; }
.atc-premium .premium-prices[hidden] + .premium-status { grid-column:auto; margin:0; }
.atc-premium .premium-status:empty { display:none; }
.atc-premium .premium-copy button {
  padding:13px 32px; border:0; font-size:17px; font-weight:800;
  background:linear-gradient(110deg,#ffbe7b,#ff9349); color:#1e150d;
}
.atc-premium .premium-copy button:hover { background:#ffcb98; }
.atc-premium .premium-copy button:focus-visible { outline-color:white; outline-offset:3px; }

@media (max-width:860px), (max-height:640px) {
  dialog.atc-premium { --room:14px; --gap:6px; --edge:8px; }
  .atc-premium header { padding-top:6px; gap:6px; }
  .atc-premium h2 { font-size:25px; gap:7px; }
  .atc-premium h2 svg { width:35px; }
  .atc-premium .premium-topic { min-height:44px; font-size:14px; }
  .atc-premium .premium-benefit { font-size:14px; padding:6px 9px; gap:9px; min-height:50px; }
  .atc-premium .premium-benefit small { font-size:12px; }
  .atc-premium .premium-benefit svg:first-child { width:20px; }
  .atc-premium .premium-benefit svg:last-child { display:none; }
  .atc-premium h3 { font-size:23px; margin:10px 0 4px; }
  .atc-premium .premium-description { font-size:14px; }
  .atc-premium .premium-copy { padding-block:10px; }
  .atc-premium .premium-free, .atc-premium .premium-status { font-size:13px; }
  .atc-premium .premium-prices { gap:14px; font-size:14px; }
  .atc-premium .premium-prices strong { font-size:25px; }
  .atc-premium .premium-copy button { padding:9px 22px; font-size:16px; }
}
@media (max-width:690px), (max-height:500px) {
  dialog.atc-premium { --room:10px; --gap:4px; --edge:6px; }
  .atc-premium .premium-card { border-radius:14px; }
  .atc-premium header { padding-top:2px; gap:2px; }
  .atc-premium .premium-back { padding-inline:9px; }
  .atc-premium .premium-navigation { padding:6px; }
  .atc-premium .premium-benefit { min-height:44px; font-size:13px; gap:7px; padding:4px 8px; }
  .atc-premium .premium-benefit small { display:none; }
  .atc-premium .premium-copy { padding-block:6px; }
  .atc-premium .premium-free { font-size:12px; line-height:1.3; }
  .atc-premium .premium-free strong { font-size:inherit; }
  .atc-premium .premium-prices { gap:10px; }
  .atc-premium .premium-prices strong { font-size:22px; }
  .atc-premium .premium-copy button { padding-inline:15px; }
  .atc-premium .premium-status { font-size:12px; margin-top:4px; }
  .atc-premium .premium-description { font-size:13px; line-height:1.32; }
  .atc-premium .premium-description p { min-height:0; }
  .atc-premium h3 { font-size:20px; margin:7px 0 4px; }
  .atc-premium .premium-detail { grid-template-rows:minmax(72px,1fr) auto; }
}
@media (min-width:561px) and (max-height:500px) and (orientation:landscape) {
  .atc-premium header { grid-template-columns:auto 1fr auto; column-gap:8px; }
  .atc-premium h2 { font-size:20px; }
  .atc-premium .premium-topics { grid-column:2; grid-row:1; }
  .atc-premium .premium-topic { padding-inline:0; font-size:13px; gap:4px; }
  .atc-premium .premium-topic small { font-size:11px; }
  .atc-premium .premium-back { grid-column:3; font-size:13px; }
  .atc-premium .premium-preview { min-height:130px; }
  .atc-premium .premium-body { height:340px; padding-block:6px; }
  .atc-premium .premium-free strong { display:inline; }
  .atc-premium .premium-free strong::after { content:' · '; }
}
@media (max-width:665px) and (max-height:500px) and (orientation:landscape) {
  .atc-premium h2 svg { display:none; }
  .atc-premium .premium-topic { font-size:12px; }
  .atc-premium .premium-back { padding-inline:6px; gap:3px; }
}
@media (max-width:560px), (max-width:690px) and (orientation:portrait) {
  .atc-premium .premium-card { width:min(470px,100%); }
  .atc-premium h2 { font-size:22px; }
  .atc-premium .premium-topic { padding-inline:1px; font-size:13px; gap:4px; }
  .atc-premium .premium-topic small { font-size:11px; }
  .atc-premium .premium-body {
    height:min(72dvh,630px); grid-template-columns:minmax(0,1fr);
    grid-template-rows:auto minmax(90px,1fr); overflow:auto;
  }
  .atc-premium .premium-detail { grid-row:1; grid-template-rows:clamp(85px,21dvh,210px) auto; }
  .atc-premium .premium-description { font-size:14px; }
  .atc-premium .premium-benefit { font-size:14px; padding-inline:12px; gap:12px; }
  .atc-premium .premium-benefit svg:last-child { display:block; }
  .atc-premium .premium-copy { grid-template-columns:1fr; gap:7px; padding-block:10px; }
  .atc-premium .premium-prices { justify-content:space-between; }
  .atc-premium .premium-copy button { padding-inline:24px; }
  .atc-premium .premium-status { margin-top:0; text-align:left; }
}
@media (max-width:560px) and (min-height:770px), (min-width:740px) and (min-height:380px) and (max-height:500px) {
  .atc-premium .premium-benefit small { display:block; margin-top:1px; }
}
@media (max-width:370px) {
  .atc-premium h2 svg { display:none; }
  .atc-premium .premium-topic { font-size:12px; gap:3px; }
  .atc-premium .premium-back { font-size:13px; }
}
`;
