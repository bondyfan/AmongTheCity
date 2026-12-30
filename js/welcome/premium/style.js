export const PREMIUM_CSS = `
dialog.atc-premium {
  --gold:#ffbf89; --line:#ffffff24; --room:clamp(18px,3vw,32px);
  position:fixed; inset:0; width:100%; height:100%; height:100dvh;
  max-width:none; max-height:none; margin:0; border:0;
  padding:max(10px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right))
    max(10px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));
  background:transparent; color:#fff9f3; font:500 15px/1.5 system-ui,sans-serif;
  overscroll-behavior:contain; overflow:hidden; -webkit-text-size-adjust:100%;
}
.atc-premium::backdrop { background:#040912c9; }
.atc-premium[open] { display:flex; align-items:center; justify-content:center; }
.atc-premium .premium-card {
  width:min(820px,100%); max-height:100%; display:flex; flex-direction:column;
  border-radius:20px; border:1px solid #ffffff38; background:#101923;
  box-shadow:0 24px 80px #0008; overflow:hidden;
}
.atc-premium header {
  flex:none; display:flex; align-items:center; justify-content:space-between; gap:8px;
  padding:18px var(--room); border-bottom:1px solid var(--line);
}
.atc-premium h2 { display:flex; gap:10px; align-items:center; font-size:30px; letter-spacing:-.05em; }
.atc-premium h2 svg { width:42px; color:var(--gold); }
.atc-premium button {
  display:inline-flex; align-items:center; justify-content:center; gap:8px; min-height:44px;
  min-width:44px; padding:7px; background:#ffffff0b; border:1px solid #ffffff26;
  border-radius:10px; color:inherit; font:650 14px/1.25 system-ui,sans-serif;
  cursor:pointer; touch-action:manipulation; user-select:none; -webkit-user-select:none;
}
.atc-premium button[hidden] { display:none; }
.atc-premium button:disabled { opacity:.64; cursor:progress; }
.atc-premium button:enabled:hover, .atc-premium .premium-picker:hover { background:#ffffff18; }
.atc-premium button:focus-visible, .atc-premium .premium-picker:focus-within {
  outline:3px solid var(--gold); outline-offset:2px;
}
.atc-premium button svg, .atc-premium .premium-picker svg { width:20px; flex:none; }
.atc-premium .premium-back { padding-inline:14px; }
.atc-premium .premium-body {
  display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--room);
  padding:var(--room); overflow:auto; overscroll-behavior:contain; touch-action:pan-y;
  scrollbar-width:thin; scrollbar-color:#807263 #101923; scroll-padding:12px;
}
.atc-premium .premium-body:focus-visible { outline:2px solid var(--gold); outline-offset:-4px; }
.atc-premium p { color:#d5dde5; user-select:text; -webkit-user-select:text; text-wrap:pretty; }
.atc-premium .premium-art {
  aspect-ratio:2; width:100%; border-radius:12px; background:#243047; overflow:hidden;
}
.atc-premium .premium-art svg { width:100%; height:100%; display:block; }
.atc-premium .premium-navigation { display:flex; align-items:center; gap:6px; margin-top:12px; }
.atc-premium .premium-navigation strong {
  margin-right:auto; color:var(--gold); font-size:12px; letter-spacing:.075em; text-transform:uppercase;
}
.atc-premium .premium-navigation span { font-size:13px; font-variant-numeric:tabular-nums; color:#bac9d7; margin-right:5px; }
.atc-premium .premium-prev svg { transform:rotate(180deg); }
.atc-premium .premium-picker {
  position:relative; display:flex; align-items:center; gap:9px; min-height:44px;
  padding:4px 5px; margin:0 -5px 2px; border-radius:7px; font-size:23px; line-height:1.2;
  font-weight:750; letter-spacing:-.035em;
}
.atc-premium .premium-picker svg { transform:rotate(90deg); color:var(--gold); }
.atc-premium select {
  position:absolute; inset:0; width:100%; height:100%; cursor:pointer; opacity:0;
  font:500 16px system-ui,sans-serif;
}
.atc-premium .premium-reader { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
.atc-premium .premium-preview p { min-height:4.5em; }
.atc-premium .premium-copy {
  align-self:center; padding-left:var(--room); border-left:1px solid var(--line);
}
.atc-premium h3 { font-weight:750; font-size:19px; line-height:1.25; letter-spacing:-.02em; margin-bottom:8px; }
.atc-premium p + h3 { margin-top:24px; padding-top:21px; border-top:1px solid var(--line); }
.atc-premium .premium-prices { margin-top:12px; }
.atc-premium .premium-prices strong {
  margin-right:4px; color:var(--gold); font-size:32px; line-height:1.2; letter-spacing:-.04em;
}
.atc-premium .premium-status { font-size:14px; margin-top:14px; color:#b6c4d2; }
.atc-premium .premium-copy button { width:100%; margin-top:8px; }
@media (max-width:740px), (max-height:530px) {
  dialog.atc-premium { --room:16px; font-size:14px; line-height:1.4; }
  .atc-premium header { padding-block:8px; }
  .atc-premium h2 { font-size:24px; }
  .atc-premium h2 svg { width:32px; }
  .atc-premium .premium-prices strong { font-size:26px; }
  .atc-premium .premium-picker { font-size:20px; }
  .atc-premium .premium-navigation { gap:3px; margin-top:6px; }
  .atc-premium .premium-navigation strong { font-size:11px; letter-spacing:.04em; }
  .atc-premium .premium-navigation span { font-size:12px; }
  .atc-premium p + h3 { margin-top:12px; padding-top:12px; }
  .atc-premium h3 { font-size:17px; margin-bottom:5px; }
  .atc-premium .premium-prices { margin-top:6px; }
  .atc-premium .premium-status { margin-top:8px; }
  .atc-premium .premium-art { max-height:clamp(74px,100dvh - 274px,165px); }
  .atc-premium .premium-preview p { min-height:4.2em; }
}
@media (max-width:600px) and (orientation:portrait), (max-width:530px) {
  .atc-premium .premium-card { width:min(430px,100%); border-radius:14px; }
  .atc-premium .premium-body { grid-template-columns:minmax(0,1fr); }
  .atc-premium .premium-copy { padding:var(--room) 0 0; border-left:none; border-top:1px solid var(--line); }
  .atc-premium .premium-art { max-height:clamp(76px,100dvh - 565px,186px); }
}
@media (max-width:650px), (max-height:360px) {
  dialog.atc-premium { --room:12px; }
  .atc-premium .premium-navigation span { display:none; }
  .atc-premium .premium-back { padding-inline:8px; }
  .atc-premium .premium-status { font-size:13px; }
}
@media (max-width:380px) {
  .atc-premium h2 { font-size:21px; gap:6px; }
  .atc-premium h2 svg { display:none; }
}
@media (max-height:360px) and (orientation:landscape) {
  .atc-premium header { padding-block:4px; }
  .atc-premium .premium-body { padding-block:7px; }
  .atc-premium p + h3 { margin-top:7px; padding-top:7px; }
}
`;
