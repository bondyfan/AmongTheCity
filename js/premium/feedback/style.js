export const styles = `
.atc-feedback.atc-pn-back {
  padding:max(10px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right))
          max(10px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));
}
.atc-feedback .atc-pn {
  width:min(660px,100%); max-height:min(85dvh,100%); min-width:0;
  background:radial-gradient(ellipse at top left,#35324c,transparent 65%),#191b30;
  border-color:#ffffff30; font:15px/1.45 'Avenir Next','Segoe UI',system-ui,sans-serif;
}
.atc-feedback .atc-pn-head { padding:18px 22px 4px }
.atc-feedback .atc-pn-head h2 { display:flex; align-items:center; gap:11px; font-size:clamp(20px,4vw,25px) }
.atc-feedback .atc-pn-head svg { width:27px; height:27px; color:#99eadd }
.atc-feedback .atc-pn-close { width:40px; height:40px }
.atc-feedback .atc-pn-body { padding:12px 22px 22px; overscroll-behavior:contain; scrollbar-width:thin; scrollbar-color:#888ba8 transparent }
.atc-feedback [hidden] { display:none !important }
.atc-feedback svg { width:19px; height:19px; flex:none; fill:none; stroke:currentColor; stroke-width:1.9; stroke-linejoin:round; stroke-linecap:round }
.atc-feedback p { color:#d5d7e5; margin:0 }
.atc-feedback .atc-pn-body button {
  display:inline-flex; gap:7px; align-items:center; justify-content:center;
  min-height:42px; padding:6px 13px; font:inherit; font-size:14px; font-weight:650;
  border:1px solid #ffffff26; background:#ffffff0b; color:#e7e6f4; border-radius:12px; cursor:pointer;
}
.atc-feedback .atc-pn-body button:disabled { opacity:.65; cursor:progress }
.atc-feedback :is(button,input,textarea):focus-visible { outline:2px solid #a8fff3; outline-offset:2px }
.atc-feedback :is(.fb-intro,.fb-bar,.fb-meta,.fb-pages,.fb-actions,.fb-tabs,.fb-categories) { display:flex; align-items:center; gap:10px }
.atc-feedback .fb-intro { justify-content:space-between; margin-bottom:18px }
.atc-feedback .fb-intro p { max-width:370px; text-wrap:pretty }
.atc-feedback .atc-pn-body .fb-primary { background:linear-gradient(120deg,#ffdfab,#ffb37c); color:#32212a; flex:none; border:none; font-weight:750; padding:8px 16px }
.atc-feedback .fb-bar { margin-bottom:12px; border-bottom:1px solid #ffffff20; padding-bottom:12px }
.atc-feedback .fb-bar small { margin-left:auto; color:#c3c4d6; font-size:13px }
.atc-feedback .fb-tabs { gap:3px; border-radius:14px; padding:3px; background:#0b0c1e69 }
.atc-feedback .fb-tabs button { border:none; background:none; color:#c5c6db; min-height:36px }
.atc-feedback .fb-tabs button[aria-pressed=true], .atc-feedback .fb-categories button[aria-pressed=true] {
  background:#99ebdf; color:#102f35; border-color:transparent;
}
.atc-feedback .fb-bar .fb-refresh { padding:7px; width:42px }
.atc-feedback .fb-list { margin:0; padding:0; list-style:none; display:grid; gap:10px }
.atc-feedback .fb-post {
  display:grid; grid-template-columns:minmax(0,1fr) max-content; gap:15px; align-items:center;
  padding:15px 16px; border-radius:15px; background:#ffffff09; border:1px solid #ffffff1a;
}
.atc-feedback .fb-post h3 { margin:6px 0 3px; font-size:18px; line-height:1.3; color:#fff6e8 }
.atc-feedback .fb-post :is(p,h3) { user-select:text; -webkit-user-select:text; overflow-wrap:anywhere }
.atc-feedback .fb-post p { font-size:14px }
.atc-feedback .fb-meta { font-size:12px; color:#bdbdd2 }
.atc-feedback .fb-tag { display:inline-flex; align-items:center; gap:4px; font-size:13px; font-weight:700; color:#9ae6da }
.atc-feedback .fb-tag svg { width:15px; height:15px }
.atc-feedback .fb-tag.fb-bug { color:#ffb49a }
.atc-feedback .fb-post .fb-like { flex-direction:column; min-width:56px; padding:10px 8px; gap:4px; font-weight:750; font-variant-numeric:tabular-nums }
.atc-feedback .fb-like svg { width:21px; height:21px }
.atc-feedback .fb-like[aria-pressed=true] { border-color:#ff9daf88; color:#ffb7bd; background:#ff8a9e16 }
.atc-feedback .fb-like[aria-pressed=true] svg { fill:currentColor }
.atc-feedback .fb-empty { padding:30px 10px; text-align:center; font-size:15px; color:#c6c7d9 }
.atc-feedback .fb-status:not(:empty) { font-size:14px; color:#9ae6da; margin-bottom:12px }
.atc-feedback .fb-status.fb-error { color:#ffca9f }
.atc-feedback .fb-pages:not(:empty) { margin-top:14px; justify-content:center }
.atc-feedback .fb-form { display:grid; gap:15px }
.atc-feedback label { font-size:14px; font-weight:650 }
.atc-feedback label small { float:right; color:#c3c4d6; font-weight:500; font-size:13px }
.atc-feedback .fb-form :is(input,textarea) {
  display:block; box-sizing:border-box; width:100%; margin-top:6px; border-radius:12px;
  padding:11px 13px; border:1px solid #ffffff38; background:#0d0d1d8f; color:white;
  font:inherit; font-size:16px; font-weight:400; user-select:text; -webkit-user-select:text;
}
.atc-feedback :is(input,textarea)::placeholder { color:#b4b4c9 }
.atc-feedback textarea { min-height:110px; resize:vertical }
.atc-feedback .fb-form p { font-size:13px }
.atc-feedback .fb-actions { justify-content:flex-end }
@media (hover:hover) {
  .atc-feedback .atc-pn-body button:enabled:hover { filter:brightness(1.13); box-shadow:inset 0 0 0 1px #ffffff55 }
}
@media (max-width:560px), (max-height:490px) {
  .atc-feedback .atc-pn { max-height:100% }
  .atc-feedback .atc-pn-head { padding:9px 13px 0 }
  .atc-feedback .atc-pn-body { padding:8px 13px 14px }
  .atc-feedback .fb-post { padding:11px 12px; gap:10px }
  .atc-feedback .fb-post h3 { font-size:16px }
  .atc-feedback .fb-intro,.atc-feedback .fb-bar { margin-bottom:9px }
  .atc-feedback .fb-bar { padding-bottom:9px }
  .atc-feedback .fb-intro p { font-size:14px }
  .atc-feedback .fb-form { gap:10px }
  .atc-feedback textarea { min-height:70px }
  .atc-feedback .fb-tabs button { padding:6px 10px }
}
@media (max-width:460px) {
  .atc-feedback .fb-intro { flex-direction:column; align-items:stretch }
  .atc-feedback .fb-bar small { display:none }
  .atc-feedback .fb-bar { justify-content:space-between; gap:4px }
  .atc-feedback .fb-tabs button { padding:6px 8px; font-size:13px }
  .atc-feedback .fb-post .fb-like { min-width:46px }
}
@media (max-height:410px) and (min-width:500px) {
  .atc-feedback .fb-form { gap:8px }
  .atc-feedback .fb-form :is(input,textarea) { padding:8px 11px; margin-top:3px }
  .atc-feedback .fb-form textarea { min-height:64px; height:64px }
  .atc-feedback .fb-post { padding-block:9px }
}
`;
