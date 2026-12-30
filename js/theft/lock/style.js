export const skin = `
.atc-pn-back.atc-lock {
  --gold: #ffbc56;
  --mint: #58efcf;
  --cue: var(--gold);
  --text: #f9f7ef;
  --dim: #c0c9cc;
  --gap: 16px;
  --size: 56px;
  --head: 48px;
  --edge: clamp(8px, 3.2vmin, 42px);
  align-items: flex-end;
  justify-content: flex-end;
  padding: max(4px, env(safe-area-inset-top)) max(var(--edge), env(safe-area-inset-right))
    max(var(--edge), env(safe-area-inset-bottom)) max(var(--edge), env(safe-area-inset-left));
  background: linear-gradient(140deg, transparent 47%, #05090d42);
  overscroll-behavior: contain;
  -webkit-tap-highlight-color: transparent;
  touch-action: none;
}
.atc-lock[data-tone="good"] { --cue: var(--mint); }
.atc-lock[data-tone="bad"] { --cue: #ff796c; }
.atc-lock .atc-pn {
  width: min(100%, 538px);
  max-height: 100%;
  color: var(--text);
  font: 500 15px/1.26 system-ui, sans-serif;
  font-variant-numeric: tabular-nums;
  border: 1px solid #838b8b;
  border-radius: 17px;
  background:
    repeating-linear-gradient(#fff0 0 2px, #ffffff05 2px 3px, #0001 3px 4px),
    linear-gradient(122deg, #30363a, #1a2024 38%, #20272a 78%, #11181a);
  box-shadow: inset 0 2px 1px #fff3, inset 0 -3px 1px #080b0f, 0 4px 0 #070a0d, 0 10px 24px #0007;
  -webkit-touch-callout: none;
  -webkit-text-size-adjust: 100%;
  user-select: none;
  touch-action: none;
  overflow: hidden;
}
.atc-lock .atc-pn-head {
  flex: none;
  height: var(--head);
  gap: 12px;
  padding: 0 5px 0 var(--gap);
  background: linear-gradient(115deg, #060c0fa6, #0d111580);
  border-bottom: 1px solid #4d5557;
  box-shadow: inset 0 -1px #0f1416;
}
.atc-lock .atc-pn-head h2 {
  display: flex;
  align-items: center;
  flex: none;
  gap: 9px;
  font-size: 16px;
  font-weight: 720;
  letter-spacing: -.3px;
  white-space: nowrap;
}
.atc-lock .atc-pn-head svg { width: 20px; color: var(--gold); }
.atc-lock .atc-pn-sub {
  min-width: 0;
  color: var(--dim);
  text-overflow: ellipsis;
  overflow: hidden;
  font-size: 14px;
}
.atc-lock .atc-pn-close { width: 44px; height: 44px; font-size: 18px; border: 0; color: #ebefed; }
.atc-lock :focus-visible { outline: 2px solid #fff; outline-offset: -2px; }
.atc-lock .atc-pn-body {
  display: grid;
  grid-template-columns: 45% minmax(0, 1fr);
  grid-template-areas: "face status" "face gauge" "drag action";
  grid-template-rows: 1fr auto var(--size);
  gap: 12px var(--gap);
  padding: var(--gap) var(--gap) calc(var(--gap) + 4px);
  touch-action: none;
}
.alk-face {
  grid-area: face;
  display: grid;
  place-items: center;
  min-height: 0;
  cursor: ew-resize;
  color: var(--cue);
  touch-action: none;
}
.alk-face svg { display: block; width: 100%; max-height: min(204px, 37dvh); pointer-events: none; }
.alk-status { grid-area: status; display: flex; flex-direction: column; min-width: 0; }
.alk-step, .alk-values {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 650;
  letter-spacing: .09em;
  color: var(--dim);
  text-transform: uppercase;
}
.alk-step { min-height: 26px; }
.alk-step b { margin-left: .2em; color: var(--text); font-size: 15px; letter-spacing: 0; }
.alk-cells { display: flex; gap: 4px; }
.alk-cells i {
  width: 13px;
  height: 21px;
  border-radius: 3px;
  border: 1px solid #030607;
  background: linear-gradient(90deg, #34393d, #51595b 55%, #383c3e);
  box-shadow: inset 0 4px 0 #13181a, inset 0 -3px #1c2226, 0 1px 0 #5e686b;
}
.alk-cells i.next { background: linear-gradient(90deg, #b26c24, #ffd892, #e99435); box-shadow: inset 0 2px #494039, inset 0 -3px #8b4e14, 0 0 7px #ffae3940; }
.alk-cells i.fixed { background: var(--mint); box-shadow: inset 0 8px #081516, inset 0 -2px #2e8c79; }
.alk-hint { display: grid; align-content: center; flex: 1; padding: 7px 0; gap: 4px; }
.alk-hint strong { color: var(--cue); font-size: 23px; font-weight: 730; letter-spacing: -.035em; }
.alk-hint span { color: var(--text); font-size: 15px; }
.alk-gauge { grid-area: gauge; padding: 8px 11px 12px; }
.alk-gauge, .alk-drag {
  background: linear-gradient(#070a0c, #11181b);
  border-radius: 8px;
  border: 1px solid #060809;
  box-shadow: 0 1px #6b7475, inset 0 2px 5px #0008;
}
.alk-values span { color: var(--text); letter-spacing: 0; }
.alk-bar {
  position: relative;
  height: 15px;
  margin-top: 7px;
  background: repeating-linear-gradient(to right, #495052 0 1px, #272f33 1px 5%);
  border-radius: 2px;
}
.alk-bar i { position: absolute; inset-block: 0; }
.alk-fill { background: linear-gradient(#ffd983, #dc7f26); }
[data-tone="bad"] .alk-fill { background: #e44333; }
.alk-bar .alk-zone {
  inset-block: -2px;
  background: repeating-linear-gradient(120deg, #1b7b68 0 4px, #2bac95 4px 7px);
  border: 2px solid var(--mint);
  border-radius: 2px;
}
.atc-lock[data-zone="true"] .alk-zone { background: #2ab998; box-shadow: 0 0 11px #2eebc788; }
.alk-bar .alk-mark {
  width: 5px;
  inset-block: -5px;
  transform: translateX(-50%);
  border-radius: 2px;
  background: white;
  box-shadow: 0 0 0 1px #0009, 0 1px 4px #000b;
}
.alk-drag {
  grid-area: drag;
  display: grid;
  align-content: center;
  position: relative;
  gap: 2px;
  touch-action: none;
  cursor: ew-resize;
}
.alk-rail {
  position: relative;
  display: flex;
  align-items: center;
  height: 26px;
  margin: 0 25px;
  background: repeating-linear-gradient(to right, #4b565a 0 1px, transparent 1px 7px) center / 100% 11px no-repeat;
}
.alk-rail span { position: absolute; left: -18px; top: -3px; color: var(--gold); font: bold 26px/1 sans-serif; }
.alk-rail span + span { left: auto; right: -18px; }
.alk-thumb {
  position: absolute;
  width: 40px;
  height: 100%;
  transform: translateX(-50%);
  border: 1px solid #aeb7b4;
  border-radius: 6px;
  background: linear-gradient(175deg, #909994, #4d5659 41%, #3b4448 70%, #646a6a);
  box-shadow: inset 0 1px #e6e8df, 0 2px 4px #000d;
}
.alk-thumb::before, .alk-thumb::after {
  content: "";
  position: absolute;
  inset: 5px 6px;
  background: repeating-linear-gradient(90deg, #151d21 0 2px, #9aa19f 2px 3px, transparent 3px 6px);
}
.alk-thumb::after { inset: -2px calc(50% - 2px); background: var(--gold); box-shadow: 0 0 1px 1px #271608; }
.alk-action {
  grid-area: action;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 9px;
  padding: 0 8px;
  margin-bottom: 3px;
  border: 1px solid #f6bf66;
  border-radius: 8px;
  background: linear-gradient(#ffd589, #ffae3c);
  box-shadow: inset 0 2px #ffedba, 0 3px #90541b, 0 5px 5px #0008;
  color: #251707;
  font: 750 17px/1 system-ui, sans-serif;
  cursor: pointer;
  touch-action: none;
}
.alk-action svg { width: 22px; }
.alk-action > *, .alk-drag > * { pointer-events: none; }
.atc-lock[data-active="true"] .alk-action, .alk-action:active {
  transform: translateY(3px);
  background: #f8b84d;
  box-shadow: inset 0 2px 4px #65380560, 0 1px #976126;
}
.atc-lock[data-zone="true"] .alk-action { background: var(--mint); border-color: #93ffe3; color: #032d29; box-shadow: 0 2px #228775; }
.atc-lock[data-tone="bad"] .alk-action { background: #ff9380; border-color: #ffaf9f; box-shadow: 0 2px #a54134; }
.alk-keys { color: #d7dedb; font-size: 12px; text-align: center; }
.atc-lock kbd { border: 1px solid currentColor; border-radius: 4px; padding: 0 4px; font: 600 11px/1.3 system-ui, sans-serif; opacity: .8; }
@media (pointer: coarse), (max-width: 500px) {
  .alk-keys, .alk-action kbd { display: none; }
  .alk-rail { height: 36px; }
  .alk-action { font-size: 18px; }
}
@media (max-width: 1000px) {
  .atc-pn-back.atc-lock { justify-content: center; }
}
@media (max-height: 510px) and (min-width: 501px) {
  .atc-pn-back.atc-lock { --gap: 10px; --head: 44px; --size: 49px; --edge: 7px; }
  .atc-lock .atc-pn { width: min(100%, 483px); }
  .atc-lock .atc-pn-body { row-gap: 8px; }
  .alk-face svg { max-height: clamp(132px, 41dvh, 174px); }
  .alk-hint { padding: 3px 0; gap: 2px; }
  .alk-hint strong { font-size: 20px; }
  .alk-hint span { font-size: 14px; }
  .alk-gauge { padding: 5px 8px 9px; }
  .alk-bar { margin-top: 5px; height: 12px; }
}
@media (max-width: 500px) {
  .atc-pn-back.atc-lock { --gap: 12px; --size: 57px; --head: 44px; --edge: 6px; }
  .atc-lock .atc-pn { width: min(100%, 384px); }
  .atc-lock .atc-pn-head { gap: 7px; }
  .atc-lock .atc-pn-head h2 { gap: 5px; font-size: 15px; }
  .atc-lock .atc-pn-body {
    grid-template-areas: "face face" "status status" "gauge gauge" "drag action";
    grid-template-columns: 1.28fr 1fr;
    grid-template-rows: auto auto auto var(--size);
    row-gap: 9px;
  }
  .alk-face svg { max-height: clamp(124px, 27dvh, 200px); }
  .alk-status { align-items: stretch; }
  .alk-hint { text-align: center; padding: 4px 0 0; gap: 2px; }
  .alk-hint strong { font-size: 21px; }
  .alk-hint span { font-size: 14px; }
  .alk-step { min-height: 22px; }
  .alk-cells i { height: 18px; }
  .alk-action { font-size: 16px; gap: 4px; padding: 0 3px; }
  .alk-rail { margin-inline: 21px; }
  .alk-gauge { padding: 6px 10px 11px; }
}
@media (max-width: 500px) and (max-height: 470px) {
  .atc-lock .atc-pn-body {
    grid-template-areas: "face status" "gauge gauge" "drag action";
    grid-template-rows: 1fr auto var(--size);
    grid-template-columns: 1fr 1fr;
  }
  .alk-hint strong { font-size: 16px; }
  .alk-cells { display: none; }
  .alk-status { justify-content: center; }
  .alk-step { justify-content: center; }
  .alk-face svg { max-height: 108px; }
}
@media (max-height: 300px) and (min-width: 501px) {
  .atc-pn-back.atc-lock { --edge: 4px; --size: 47px; --gap: 6px; }
  .atc-lock .atc-pn-body { row-gap: 5px; }
  .alk-step { min-height: 21px; }
  .alk-face svg { max-height: 107px; }
  .alk-hint { padding-block: 0; }
  .alk-hint strong { font-size: 17px; }
  .alk-gauge { display: flex; align-items: center; gap: 12px; padding: 8px; }
  .alk-values { min-width: 79px; }
  .alk-bar { flex: 1; margin: 0; }
}
@media (max-height: 340px) and (max-width: 500px) {
  .atc-pn-back.atc-lock { --edge: 4px; --size: 47px; --gap: 6px; }
  .atc-lock .atc-pn-body { row-gap: 5px; }
  .alk-face svg { max-height: 94px; }
  .alk-hint { padding: 0; }
  .alk-hint span { font-size: 13px; }
  .alk-action { font-size: 14px; }
  .alk-gauge { display: flex; align-items: center; gap: 12px; padding: 8px; }
  .alk-bar { flex: 1; margin: 0; }
}
@media (prefers-reduced-motion: no-preference) {
  .atc-lock[data-active="false"] .alk-core { transition: transform .18s cubic-bezier(.15,1.42,.4,1); }
  .alk-cells i { transition: box-shadow .12s, background-color .12s; }
  .alk-action { transition: transform .06s ease-out; }
}
`;
