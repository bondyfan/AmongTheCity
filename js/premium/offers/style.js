export const styles = `
dialog.atc-offer {
  position:fixed; inset:0; width:100%; height:100%; max-width:none; max-height:none;
  margin:0; border:0; padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right))
    max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left));
  box-sizing:border-box; background:transparent; color:#f2f5fc; font:15px/1.45 "Trebuchet MS",system-ui,sans-serif;
}
dialog.atc-offer::backdrop { background:#04091296 }
dialog.atc-offer[open] { display:grid; place-items:center; grid-template-rows:minmax(0,1fr) }
.atc-offer section {
  box-sizing:border-box; width:min(440px,100%); min-width:0; max-height:100%; overflow:auto;
  overscroll-behavior:contain; padding:0 clamp(16px,4vw,24px) 20px; border:1px solid #54637c;
  border-radius:18px; background:linear-gradient(145deg,#202b3e,#121a2a 76%);
  box-shadow:0 12px 50px #01081788; overflow-wrap:anywhere; user-select:text; -webkit-user-select:text;
}
.atc-offer header,.atc-offer strong,.atc-offer footer,.atc-offer .atc-btn {
  display:flex; align-items:center; gap:8px;
}
.atc-offer header { margin:8px 0 6px; flex-wrap:wrap }
.atc-offer strong { color:#ffc679; font-size:16px }
.atc-offer strong svg { width:32px }
.atc-offer .atc-pn-close { width:44px; height:44px; margin:0 -8px 0 auto; border:0 }
.atc-offer h2 { font-size:clamp(21px,5vw,25px); line-height:1.15; margin:0 0 8px }
.atc-offer p { color:#cfd9ec; margin:0 }
.atc-offer #offer-free { margin:16px 0; padding:12px 14px; border-radius:10px; background:#83e8ba0f; color:#e4f4f2 }
.atc-offer b { display:block; font-size:14px; color:#92e7c2; margin-bottom:2px }
.atc-offer footer { flex-wrap:wrap; gap:10px }
.atc-offer .atc-btn { justify-content:center; flex:1 1 auto; min-height:44px; white-space:normal; font-size:14px; gap:4px }
.atc-offer .atc-btn svg { width:16px }
.atc-offer button:focus-visible { outline:2px solid #fff; outline-offset:3px }
.atc-offer [role=status] { font-size:13px }
@media (max-width:400px) {
  .atc-offer .atc-btn { flex-basis:100% }
  .atc-offer strong { gap:4px }
}
@media (max-height:400px) {
  .atc-offer header { margin:0 }
  .atc-offer #offer-free { margin:8px 0; padding:8px 12px }
  .atc-offer section { padding-bottom:12px }
}
`;
