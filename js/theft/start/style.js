// Mounted with the instrument so direct ES modules and bundled play share the same skin.
export const skin = `
.atc-start.atc-pn-back {
  --gold:#ffbf62; --ice:#6df6da; --bad:#ff8074; --tone:var(--gold);
  --gap:clamp(7px,2.4vw,14px);
  align-items:flex-end; padding:max(5px,env(safe-area-inset-top)) max(6px,env(safe-area-inset-right))
    max(min(5vh,44px),calc(env(safe-area-inset-bottom) + 6px)) max(6px,env(safe-area-inset-left));
  background:linear-gradient(transparent 62%,#02050729);
  touch-action:none; overscroll-behavior:none; -webkit-tap-highlight-color:transparent;
}
.atc-start *, .atc-start *::before, .atc-start *::after {box-sizing:border-box}
.atc-start[data-phase="error"] {--tone:var(--bad)}
.atc-start:is([data-phase="hit"],[data-phase="success"],[data-zone="true"]) {--tone:var(--ice)}
.atc-start .atc-pn {
  position:relative; isolation:isolate; display:block; width:min(464px,100%); max-height:100%; outline:none;
  border:1px solid #939286; border-radius:17px; padding:3px var(--gap) var(--gap);
  background:repeating-linear-gradient(0deg,#fff1 0,transparent 1px,transparent 3px),
    linear-gradient(119deg,#535658,#303439 26%,#222527 60%,#383e40 85%,#25292b);
  box-shadow:inset 0 1px #e1dbc577,inset 0 -3px 4px #060809aa,0 0 0 2px #090e0f,0 13px 32px #0009;
  color:#fff5e3; font:600 15px/1.2 system-ui,sans-serif;
  font-variant-numeric:tabular-nums; user-select:none; -webkit-user-select:none;
  -webkit-touch-callout:none; -webkit-text-size-adjust:100%;
}
.atc-start .atc-pn-head {
  position:relative; height:55px; padding:0; gap:9px; border:none;
}
.atc-start .atc-pn-head::before {
  content:""; display:block; width:24px; height:20px; flex:none; transform:skewX(-19deg);
  background:repeating-linear-gradient(90deg,var(--gold) 0 5px,transparent 5px 8px);
  filter:drop-shadow(0 1px #181613);
}
.atc-start .atc-pn-head h2 {
  font:800 16px/1.05 system-ui,sans-serif; text-transform:uppercase; letter-spacing:.03em;
  text-shadow:0 1px 2px #040607; overflow:hidden; white-space:nowrap; text-overflow:ellipsis;
}
.ats-car {
  display:block; margin-top:3px; white-space:nowrap; text-overflow:ellipsis; overflow:hidden;
  color:#ced2ce; font:550 12px/1.1 system-ui,sans-serif; text-transform:none; letter-spacing:0;
}
.atc-start .atc-pn-sub {
  flex:none; display:grid; justify-items:end; gap:5px; font:700 14px/1 ui-monospace,monospace;
  color:#e6e1d4; letter-spacing:.05em;
}
.ats-lights {display:flex; gap:3px}
.ats-lights i {
  display:block; width:10px; height:5px; border-radius:1px; background:#131718;
  box-shadow:0 1px #ffffff38,inset 0 1px 2px #000;
}
.ats-lights .ats-now {background:var(--gold); box-shadow:0 0 6px #ffb84c66}
.ats-lights .ats-ok {background:var(--ice); box-shadow:0 0 6px #5effd966}
.atc-start button {
  appearance:none; padding:0; font:inherit; border:0; color:inherit; cursor:pointer;
  touch-action:none; -webkit-touch-callout:none; text-align:center;
}
.atc-start .atc-pn-close {
  width:44px; height:44px; margin-right:-5px; color:#e9e7dc; font-size:17px; background:none;
}
.atc-start .atc-pn-close:is(:hover,:active) {background:#0d0f114d}
.atc-start .atc-pn-body {
  display:grid; padding:0; gap:9px; touch-action:none; overflow:visible; color:var(--tone);
}
.ats-instruction {
  grid-row:1; display:flex; align-items:center; justify-content:space-between; gap:5px;
  min-height:32px; border-radius:6px; border-top:1px solid #090b09;
  background:#101515; padding:5px 11px; box-shadow:0 1px #ffffff38;
  text-shadow:0 0 9px color-mix(in srgb,var(--tone) 28%,transparent);
}
.ats-message {flex:1; text-align:center; font-weight:680; text-wrap:balance}
.ats-count:not(:empty) {flex:none; padding-left:9px; border-left:1px solid #56605a; font:700 14px/1.15 ui-monospace,monospace}
.ats-face {
  position:relative; overflow:hidden; border:2px solid #08090a; border-radius:10px;
  box-shadow:0 1px #ffffff52,0 -1px #131619,inset 0 3px 10px #020304;
  background:linear-gradient(130deg,#171e20,#0c1012 65%);
}
.ats-face::after {
  content:""; position:absolute; inset:0; pointer-events:none; box-shadow:inset 0 2px 6px #000a;
  background:linear-gradient(162deg,#ffffff12,transparent 50%,#0001 50%,transparent);
}
.ats-face svg {display:block; width:100%; height:auto}
.ats-face text {text-anchor:middle; font:bold 13px ui-monospace,monospace; fill:#dbdaca}
.ats-face .ats-engraving {letter-spacing:.1em; fill:#acb6b3; font-weight:600}
.ats-face :is(.ats-actual,.ats-goal) {font-size:25px; fill:#f9f4e3}
.ats-face .ats-goal {fill:currentColor}
.ats-cursor {filter:drop-shadow(0 0 4px #ffedb9bb)}
.ats-row {display:flex; gap:10px}
.atc-start .ats-pad {
  display:flex; position:relative; justify-content:center; align-items:center; gap:9px;
  flex:1; min-height:60px; padding:7px; color:#eee9de; font-size:16px; font-weight:680;
  background:linear-gradient(#42474b,#2e3439 55%,#292e31);
  border-radius:9px; border:1px solid #111518; box-shadow:inset 0 1px 1px #ffffff7d,
    inset 0 -4px 2px #0f14177d,0 2px 2px #070d10,0 0 0 2px #1a1d1f;
}
.ats-pad svg {width:27px; height:27px}
.ats-pad kbd {font:700 17px/1 monospace; color:#dad9d4; background:#0b0c0e80; border-radius:5px; padding:2px 5px}
.atc-start .ats-pad.ats-aim {
  color:var(--tone); border-color:currentColor;
  background:linear-gradient(#554939,#352d24 75%,#211f1a);
}
.atc-start .ats-pad:is(.ats-held,:active) {
  box-shadow:inset 0 2px 5px #0009,0 1px #fff3; transform:translateY(2px);
}
.atc-start[data-mode="tiles"] .atc-pn {width:min(416px,100%)}
.ats-field {
  --rim:clamp(18px,5.5vw,25px);
  position:relative; display:grid; grid-template-columns:repeat(var(--cols),1fr);
  width:min(100%,calc(var(--cols)*68px + 2*var(--rim))); justify-self:center;
  padding-inline:var(--rim); background:#101516; border-radius:9px;
  box-shadow:0 1px #ffffff52,0 -1px 1px #0c0d0f, inset 0 2px 6px #0009;
}
.ats-port {
  position:absolute; left:3px; transform:translateY(-50%); height:24px; width:calc(var(--rim) - 6px);
  background:var(--tone); clip-path:polygon(0 0,100% 50%,0 100%,0 70%,40% 50%,0 30%);
}
.ats-end {left:auto; right:3px}
.atc-start .ats-cell {
  display:block; position:relative; aspect-ratio:1; width:100%; min-width:0; border-radius:7px;
  overflow:hidden; color:#98a7ab; background:radial-gradient(circle at 50% 20%,#495157,#272f33 80%);
  box-shadow:inset 0 0 0 1.5px #0b1013,inset 0 2px 0 1px #697074,inset 0 -3px 0 1px #131819;
}
.atc-start .ats-cell:active {background:#555e5e}
.ats-cell svg {width:100%; height:100%; display:block; position:absolute; inset:0}
.ats-cell g {transform-origin:center; transition:transform .135s cubic-bezier(.15,.7,.35,1)}
.ats-cell .ats-strand {stroke:#5a6668}
.atc-start .ats-cell.ats-lit {color:var(--tone)}
.ats-lit .ats-strand {stroke:#fff8df; stroke-dasharray:6 6; animation:ats-flow .85s linear infinite}
.ats-reverse .ats-strand {animation-direction:reverse}
.ats-crystal {display:none}
.ats-jewel .ats-crystal {display:block; color:#ffca66}
.ats-jewel.ats-lit .ats-crystal {color:var(--ice)}
.atc-start button:focus-visible {outline:3px solid white; outline-offset:-4px; z-index:1}
@keyframes ats-flow {to {stroke-dashoffset:-24}}
.ats-keys {display:none}
@media (hover:hover) {
  .atc-start :is(.ats-pad,.ats-cell):hover {filter:brightness(1.2)}
}
@media (hover:hover) and (min-height:511px) {
  .ats-keys {display:block; text-align:center; font-size:12px; color:#d5d9d7}
}
@media (min-width:940px) and (min-height:511px) {
  .atc-start.atc-pn-back {justify-content:flex-end; padding-right:clamp(22px,3vw,54px)}
}
@media (pointer:coarse) {
  .ats-pad kbd {display:none}
}
@media (max-width:480px) {
  .atc-start .atc-pn-head h2 {font-size:clamp(13px,3.8vw,16px)}
  .atc-start .atc-pn-head {gap:6px}
  .atc-start .atc-pn-head::before {width:16px; height:17px; margin-left:3px}
  .atc-start .atc-pn-sub {font-size:12px}
  .ats-lights i {width:7px}
  .atc-start .ats-pad {gap:5px; font-size:14px}
  .atc-start .ats-pad svg {width:23px}
  .ats-instruction {font-size:clamp(13px,3.9vw,15px); padding:4px 6px}
  .ats-count:not(:empty) {padding-left:6px; font-size:13px}
}
@media (max-width:400px) {
  .ats-pad kbd {display:none}
  .atc-start[data-mode="tiles"] .ats-instruction {min-height:44px}
}
@media (max-height:510px) {
  .atc-start.atc-pn-back {
    padding-bottom:max(6px,calc(env(safe-area-inset-bottom) + 3px)); --gap:9px;
  }
  .atc-start .atc-pn-head {height:45px}
  .atc-start .atc-pn-body {gap:6px}
  .atc-start .ats-instruction {min-height:28px; padding-block:4px}
  .ats-field {width:min(100%,calc(var(--cols)*clamp(44px,16.2dvh,62px) + 2*var(--rim)))}
}
@media (min-width:460px) and (max-height:510px) {
  .atc-start:not([data-mode="tiles"]) .atc-pn {width:min(560px,100%)}
  .atc-start:not([data-mode="tiles"]) .atc-pn-body {grid-template-columns:17% 1fr 17%}
  .atc-start .ats-instruction {grid-column:1/-1}
  .ats-face {grid-column:2; grid-row:2}
  .ats-row {display:contents}
  .atc-start .ats-pad {grid-row:2; flex-direction:column; font-size:13px}
  .atc-start .ats-pad span {display:none}
  .ats-pad svg {width:36px; height:36px}
}
@media (max-height:315px) {
  .atc-start .atc-pn {padding-block:0 6px}
  .atc-start .atc-pn-body {gap:3px}
  .atc-start .ats-pad {min-height:44px}
  .atc-start .atc-pn-head {height:44px}
  .ats-field {width:min(100%,calc(var(--cols)*44px + 2*var(--rim)))}
}
@media (prefers-reduced-motion:reduce) {
  .ats-lit .ats-strand {animation:none}
  .ats-cell g {transition:none}
}
`;
