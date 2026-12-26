// Like the menu, use system fonts. Both images are already part of the loading screen.
export const PREMIUM_CSS = `
.atc-premium-entry {
  display: flex; align-items: center; gap: 9px; width: 100%; min-height: 46px; margin: 10px 0 0;
  padding: 9px 14px; border-radius: 14px; border: 1px solid #ffc68056; cursor: pointer;
  font: inherit; font-size: 16px; font-weight: 700; letter-spacing: .3px; color: #ffe2af;
  background: linear-gradient(110deg, #67433075, #34232b88 75%); touch-action: manipulation;
}
.atc-premium-entry svg:first-child { width: 30px; color: #ffcb82; }
.atc-premium-entry svg:last-child { width: 17px; }
.atc-premium-entry small { margin-left: auto; font-size: 12px; font-weight: 550; color: #ffe8cc; }
.atc-premium-entry:hover { background-color: #9c603e54; border-color: #ffcf8dc9; }
.atc-premium-entry:focus-visible, .atc-premium button:focus-visible {
  outline: 2px solid #ffd08c; outline-offset: 3px;
}

.atc-pn-back.atc-premium {
  --gold: #ffd291;
  padding: max(10px, env(safe-area-inset-top)) max(10px, env(safe-area-inset-right))
           max(10px, env(safe-area-inset-bottom)) max(10px, env(safe-area-inset-left));
  background: #070815bb; -webkit-backdrop-filter: blur(7px); backdrop-filter: blur(7px);
}
.atc-premium .atc-pn {
  position: relative; width: min(940px,100%); max-height: 100%; overflow: hidden;
  border: 1px solid #f3cb954d; border-radius: 24px; color: #fff7ec; background: #121323;
  box-shadow: 0 28px 95px #03030a99; font-family: 'Avenir Next','Segoe UI',system-ui,sans-serif;
}
.atc-premium .atc-pn-head { position: absolute; z-index: 1; top: 16px; right: 16px; padding: 0; border: 0; }
.atc-premium .atc-pn-sub { display: none; }
.atc-premium .atc-pn-close {
  width: 44px; height: 44px; border-radius: 50%; background: #0e0e1ecc; border-color: #fff3e254;
}
.atc-premium .atc-pn-body {
  padding: 0; overscroll-behavior: contain; scrollbar-width: thin; scrollbar-color: #9e8568 #121323;
}
.atc-premium .premium-poster {
  position: relative; isolation: isolate; overflow: hidden; padding: 46px 52px;
  background: url('/assets/loading/pardubice.webp') center / cover no-repeat;
  user-select: text; -webkit-user-select: text;
}
.atc-premium .premium-poster::before, .atc-premium .premium-poster::after {
  content: ''; position: absolute; z-index: -1; pointer-events: none;
}
.atc-premium .premium-poster::before {
  height: 105%; aspect-ratio: 2/3; top: 5%; right: 1%;
  background: url('/assets/loading/traveller.webp') center bottom / contain no-repeat;
}
.atc-premium .premium-poster::after {
  inset: 0;
  background: linear-gradient(90deg, #101121 1%, #16142aeb 31%, #1b1524aa 48%, transparent 72%),
              linear-gradient(0deg, #101121cf, transparent 37%);
}
.atc-premium h2 {
  margin: 0; font-size: clamp(44px,7vw,72px); font-weight: 850; line-height: 1;
  letter-spacing: .015em; text-transform: uppercase; text-shadow: 0 4px 22px #190e1433;
}
.atc-premium h2 span {
  display: flex; align-items: center; gap: 10px; margin-bottom: 10px; color: var(--gold);
  font-size: 14px; line-height: 1.3; letter-spacing: .23em; font-weight: 700;
}
.atc-premium h2 svg { width: 46px; }
.atc-premium .premium-price {
  display: flex; align-items: center; flex-wrap: wrap; gap: 8px 18px; margin-top: 12px;
  color: #f9e9d8; font-size: 16px; font-weight: 500; line-height: 1.25;
}
.atc-premium .premium-price strong { font-size: 24px; margin-right: .14em; color: var(--gold); }
.atc-premium .premium-price b {
  display: inline-flex; align-items: center; gap: 7px; color: var(--gold); font-weight: 650;
  font-size: 13px; padding: 5px 11px; border: 1px solid #ffcc815e; background: #37242abc; border-radius: 20px;
}
.atc-premium .premium-price b::before {
  content: ''; width: 6px; height: 6px; border-radius: 50%; background: #ffb868;
}
.atc-premium h3 {
  display: flex; align-items: center; gap: 16px; margin: 38px 0 12px;
  font-size: 12px; letter-spacing: .21em; font-weight: 650; color: #ddd4cf; text-transform: uppercase;
}
.atc-premium h3::after { content: ''; width: 185px; height: 1px; background: linear-gradient(90deg,#ffddb566,transparent); }
.atc-premium li {
  display: flex; align-items: center; gap: 15px; min-height: 43px;
  font-size: 18px; font-weight: 550; line-height: 1.35;
}
.atc-premium li svg { flex: none; width: 23px; color: var(--gold); }
.atc-premium .premium-back {
  display: flex; align-items: center; justify-content: center; gap: 10px; margin-top: 32px;
  min-height: 46px; padding: 10px 20px; font: inherit; font-size: 15px; font-weight: 650;
  color: inherit; background: #ffffff10; border: 1px solid #ffffff47; border-radius: 13px;
  cursor: pointer; touch-action: manipulation; user-select: none; -webkit-user-select: none;
}
.atc-premium .premium-back svg { width: 19px; }
.atc-premium .premium-back:hover { background: #ffffff25; }
.atc-premium .atc-pn-close:hover { background: #292436; }

@media (max-width: 820px), (max-height: 640px) {
  .atc-premium .premium-poster { padding: 28px; }
  .atc-premium .premium-poster::before { max-width: 51%; }
  .atc-premium h2 { font-size: clamp(44px,7vw,56px); }
  .atc-premium .premium-price { gap: 8px 12px; font-size: 14px; }
  .atc-premium .premium-price strong { font-size: 21px; }
  .atc-premium .premium-price b { font-size: 12px; }
  .atc-premium h3 { margin: 24px 0 8px; }
  .atc-premium li { min-height: 38px; font-size: 16px; }
  .atc-premium li svg { width: 21px; }
  .atc-premium .premium-back { margin-top: 20px; }
}
@media (min-width: 560px) and (max-height: 510px) {
  .atc-premium .premium-poster { padding: 14px 26px; }
  .atc-premium h2 { font-size: 40px; }
  .atc-premium h2 span { font-size: 11px; margin-bottom: 4px; }
  .atc-premium h2 svg { width: 34px; }
  .atc-premium .premium-price { margin-top: 6px; }
  .atc-premium h3 { margin: 15px 0 5px; font-size: 11px; }
  .atc-premium li { min-height: 28px; font-size: 15px; gap: 11px; }
  .atc-premium li svg { width: 18px; }
  .atc-premium .premium-back { margin-top: 13px; min-height: 44px; }
}
@media (min-width: 560px) and (max-height: 380px) {
  .atc-premium .premium-poster { padding: clamp(8px, calc(10vh - 24px), 14px) 20px; }
  .atc-premium h2 { font-size: 34px; }
  .atc-premium h2 span { margin-bottom: 0; }
  .atc-premium .premium-price { margin-top: 4px; }
  .atc-premium .premium-price b { padding-block: 3px; }
  .atc-premium h3 { margin: 8px 0 3px; }
  .atc-premium li { min-height: clamp(23px, calc(10vh - 9px), 28px); }
  .atc-premium .premium-back { margin-top: 8px; }
}
@media (max-width: 559px) {
  .atc-premium-entry { padding: 8px 10px; gap: 6px; letter-spacing: 0; }
  .atc-premium-entry svg:first-child { width: 26px; }
  .atc-premium .atc-pn { width: min(100%,440px); border-radius: 19px; }
  .atc-premium .atc-pn-head { top: 10px; right: 10px; }
  .atc-premium .premium-poster {
    --sky: clamp(120px,24vh,222px);
    padding: var(--sky) 22px 22px; background-position: center top; background-size: auto calc(var(--sky) + 115px);
  }
  .atc-premium .premium-poster::before {
    top: 16px; right: 6%; height: calc(var(--sky) + 135px); max-width: none; background-position: center top;
  }
  .atc-premium .premium-poster::after {
    background: linear-gradient(0deg,#121323 calc(100% - var(--sky) - 108px),#121323c9 calc(100% - var(--sky) - 10px), transparent calc(100% - var(--sky) + 80px));
  }
  .atc-premium h2 { font-size: clamp(36px,12vw,55px); }
  .atc-premium h2 span { font-size: 12px; gap: 8px; margin-bottom: 6px; }
  .atc-premium h2 svg { width: 36px; }
  .atc-premium h3 { white-space: nowrap; }
  .atc-premium .premium-back { width: 100%; }
}
@media (max-width: 370px) {
  .atc-premium .premium-poster { padding-inline: 15px; padding-bottom: 15px; }
  .atc-premium .premium-price { gap: 7px; font-size: 13px; }
  .atc-premium .premium-price strong { font-size: 19px; }
  .atc-premium .premium-price b { padding: 4px 8px; }
  .atc-premium li { min-height: 34px; font-size: 15px; gap: 12px; }
}
`;
