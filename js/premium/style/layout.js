export const wardrobeCSS = `
.atc-style.atc-pn { max-height: min(94dvh,100%); }
.atc-style .fit-right { gap:10px; }
.atc-style .style-nav { display:grid; grid-template-columns:repeat(3,1fr); gap:4px; background:#0b1521; padding:4px; border-radius:12px; }
.atc-style .style-nav button { font-size:14px; padding:12px 4px; color:#bed1df; font-weight:bold; background:transparent; }
.atc-style .style-nav [aria-pressed=true] { color:#102337; background:#bde8ed; }
.atc-style :is(button,input):focus-visible { outline:2px solid #fff; outline-offset:2px; }
.atc-style .style-editor { background:#223345; font-size:14px; padding:12px; }
.atc-style .style-editor:enabled:hover { background:#34475c; }
.atc-style .style-editor:disabled { cursor:default; }
.atc-style .fit-list { flex-wrap:nowrap; max-height:min(28vh,245px); overflow:auto; overscroll-behavior:contain; padding:4px; margin:-4px; }
.atc-style .fit-piece { text-align:left; overflow-wrap:anywhere; min-height:44px; flex:none; font-size:14px; padding:12px; }
.atc-style .fit-piece small,.atc-style .fit-piece i { flex:none; }
.atc-style .fit-tabs button { padding:9px; font-size:13px; min-height:38px; }
.atc-style .fit-foot { line-height:1.45; }
.atc-style .fit-status { font-size:14px; line-height:1.4; }
.atc-style .style-group { display:flex; flex-direction:column; gap:10px; min-width:0; }
.atc-style .style-title { margin:0; font-size:22px; color:#fff6e2; }
.atc-style .style-label { color:#ffdb99; letter-spacing:.09em; text-transform:uppercase; font-weight:bold; font-size:12px; }
.atc-style .style-confirm { font-size:16px; overflow-wrap:anywhere; line-height:1.45; }
.atc-style .style-name { border-radius:8px; border:1px solid #597087; padding:10px; color:white; background:#0b1724; font-family:inherit; font-size:16px; min-width:0; width:100%; box-sizing:border-box; user-select:text; }
.atc-style .style-name::placeholder { color:#bcd3ec; }
.atc-style .fit-piece[aria-pressed=true] small { color:#d5faff; }
.atc-style .fit-view { display:flex; flex-direction:column; gap:9px; background:none; min-height:460px; }
.atc-style .style-mirror { position:relative; flex:1; border-radius:12px; background:radial-gradient(ellipse at 48% 39%,#697889,#324253 63%,#223043); }
.atc-style .fit-view small { bottom:7px; color:#d5e6f4; font-size:12px; }
@media(max-width:660px) {
  .atc-style .fit-view { min-height:calc(25dvh + 47px); gap:6px; }
  .atc-style .style-editor { padding:10px; font-size:13px; }
  .atc-style .fit-view small { display:none; }
  .atc-style .atc-pn-head { padding:6px 12px; }
  .atc-style .fit-list { max-height:23dvh; }
  .atc-style .fit-tabs button { padding:7px; }
  .atc-style .fit-piece { padding:10px 8px; gap:6px; font-size:13px; }
  .atc-style .style-nav button { font-size:13px; }
}
@media(min-width:570px) and (max-height:540px) {
  .atc-style .atc-pn-body { grid-template-columns:34% 1fr; gap:12px; }
  .atc-style .fit-view { min-height:63dvh; height:63dvh; position:sticky; top:0; }
  .atc-style .style-editor { font-size:12px; padding:9px; }
  .atc-style .fit-view small { display:none; }
  .atc-style .fit-list { max-height:39dvh; }
}
`;
