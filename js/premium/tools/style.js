export const style = `
.tt-workbench {
  font:500 14px/1.35 system-ui,sans-serif; font-variant-numeric:tabular-nums;
  color:#e7f2f6; display:grid; gap:10px; overflow-wrap:anywhere;
}
.tt-workbench [hidden] {display:none}
.tt-workbench button, .tt-workbench select {
  min-height:44px; min-width:0; cursor:pointer; padding:6px 9px;
  font:650 13px/1.2 system-ui,sans-serif; touch-action:manipulation;
  border-radius:9px; color:#d5e6ee; background:#172a35; border:1px solid #3b505e;
}
.tt-workbench select {width:100%; color-scheme:dark; font-size:16px}
.tt-workbench button:enabled:hover {border-color:white}
.tt-workbench :focus-visible {outline:2px solid white; outline-offset:1px}
.tt-workbench button:disabled {opacity:.68; cursor:default}
.tt-workbench [aria-pressed=true] {color:#b4ffed; background:#1b3d40; border-color:#83ebce}
.tt-workbench button.tw-action {background:#9befcf; color:#0d2826}
.tt-workbench small {display:block; font-size:12px; color:#bed1dc}
.tw-row {display:flex; align-items:center; gap:6px}
.tw-row > button, .tw-row > select {flex:1}
.tw-row > small {flex:1.2; text-align:center; color:#ffcf95; font-weight:650}
.tw-stack {display:grid; gap:10px}
.tw-preview {
  display:flex; align-items:center; justify-content:space-between; gap:10px;
  border:1px solid; border-radius:12px; padding:8px 14px; text-shadow:0 1px 3px #000;
  box-shadow:inset 0 2px 6px #0005;
}
.tw-preview svg {flex:none; width:40%; max-width:192px; filter:drop-shadow(1px 4px 3px #0009)}
.tw-preview strong {display:block; font-size:17px}
.tw-preview small {color:#f5f6fb; margin-top:3px}
.tw-paints {display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:5px}
.tw-paints button {font-size:12px; padding:5px 2px}
.tw-paints button::before {
  content:""; display:block; height:15px; border-radius:4px;
  margin:0 3px 4px; background:var(--sample); border:1px solid #ffffff36;
}
.tw-footer {display:grid; grid-template-columns:1fr minmax(36%,auto); gap:8px; align-items:center}
.tw-footer span {font-size:13px; color:#ffdbad}
.tw-report {border-collapse:collapse; text-align:left; font-size:13px; width:100%}
.tw-report td, .tw-report th {padding:6px 3px; border-bottom:1px solid #8296a434}
.tw-report thead {color:#afc3cf}
.tw-report caption {text-align:left; font-weight:700; font-size:14px; color:#8ce4c9; margin-bottom:4px}
.tw-report .tw-absent {color:#ffd39e}
.tw-log {margin:0; padding:0; list-style:none; font-size:13px}
.tw-log li {padding:7px 0; border-top:1px solid #8296a434}
.tw-log strong {color:#90edd2}
@media (max-width:440px) {
  .tw-preview {padding:8px}
  .tw-preview strong {font-size:15px}
  .tw-row > button {padding:5px; font-size:12px}
  .tw-paints button {font-size:11px}
  .tw-report {font-size:12px}
  .tw-footer {grid-template-columns:1fr}
}
@media (max-height:520px) {
  .tt-workbench, .tw-stack {gap:6px}
  .tw-preview {padding:4px 12px}
  .tw-preview svg {max-width:137px}
  .tw-preview strong {font-size:15px}
}
@media (max-height:520px) and (min-width:560px) {
  .tt-workbench:has(.tw-editor:not([hidden])) {grid-template-columns:minmax(0,4fr) minmax(0,5fr)}
  .tt-workbench:has(.tw-editor:not([hidden])) > .tw-row {grid-column:2; grid-row:1}
  .tw-editor {display:contents}
  .tw-preview {grid-column:1; grid-row:2; gap:6px; padding:4px 8px}
  .tw-preview svg {width:34%}
  .tw-preview small {font-size:11px}
  .tw-paints {grid-column:2; grid-row:2; gap:3px}
  .tw-paints button {font-size:11px}
  .tw-editor > .tw-row {grid-column:2; grid-row:3}
  .tw-editor > small {align-self:center}
  .tw-editor > select:not([hidden]) + small {display:none}
  .tw-editor > select {font-size:14px}
  .tw-footer {grid-column:1/-1}
}
`;
