// Shared between the World page and Dev tools, scoped inside Settings.
export const WORLD_CSS = `
#atc-set .sw-fields {
  display: grid; gap: 18px; min-width: 0;
  font: 500 14px/1.3 system-ui, sans-serif;
}
#atc-set .sw-field { min-width: 0; }
#atc-set .sw-field h3 {
  display: flex; align-items: center; gap: 5px;
  margin: 0 0 8px; font-size: 15px; font-weight: 650;
}
#atc-set .sw-field h3 small { margin-left: auto; font-size: 12px; color: #b7c8df; font-weight: 500; }
.sw-options { display: grid; gap: 7px; grid-template-columns: repeat(5, minmax(0,1fr)); }
#atc-set :is(.sw-choice, .sw-toggle, .sw-locked) {
  appearance: none; min-width: 0; min-height: 44px; margin: 0; padding: 0;
  cursor: pointer; touch-action: manipulation; overflow: hidden;
  border-radius: 10px; border: 1px solid #40516a; background: #222f42;
  color: #e0ecfc; font: 600 13px/1.25 system-ui, sans-serif;
}
#atc-set :is(.sw-choice, .sw-toggle, .sw-locked):focus-visible {
  outline: 2px solid #d5f5ff; outline-offset: 2px;
}
@media (hover: hover) {
  #atc-set :is(.sw-choice, .sw-toggle, .sw-locked):hover { background: #304158; border-color: #9cbbdf; }
}
#atc-set .sw-choice { position: relative; }
#atc-set .sw-choice[aria-pressed=true] {
  border-color: #ffba62; background: #ffba62; color: #151c29;
  box-shadow: 0 0 0 1px #ffba62;
}
#atc-set .sw-season .sw-choice[aria-pressed=true]::after {
  content: '✓'; position: absolute; top: 4px; right: 4px;
  font-size: 13px; font-weight: 900; line-height: 19px;
  width: 19px; border-radius: 50%; background: #ffba62; box-shadow: 0 1px 5px #14213566;
}
.sw-town { display: block; width: 100%; height: auto; }
.sw-season .sw-choice span { display: block; padding-block: 7px; }
.sw-weather .sw-choice svg { display: block; width: 24px; height: 24px; margin: 0 auto 6px; color: #a4cdf2; }
#atc-set .sw-weather .sw-choice { padding: 10px 0 8px; }
.sw-weather [value=clear] svg { color: #ffce75; }
.sw-weather [aria-pressed=true] svg { color: inherit; }
.sw-lower { display: grid; grid-template-columns: minmax(0,1fr) 145px; gap: 20px; }
.sw-traffic .sw-options { grid-template-columns: repeat(4, minmax(0,1fr)); }
#atc-set .sw-toggle {
  width: 100%; display: flex; align-items: center; justify-content: space-between;
  padding-inline: 12px; gap: 8px; background: #192437;
}
.sw-police h3 svg { width: 17px; }
.sw-rule { display: block; font-size: 12px; line-height: 1.25; max-width: 154px; color: #b7c8df; }
#atc-set .atc-set-grid .sw-police { display: flex; align-items: center; justify-content: space-between; padding-inline: 12px; }
#atc-set .atc-set-grid .sw-police h3 { margin: 0; font-size: 13.5px; }
#atc-set .atc-set-grid .sw-toggle { width: 136px; }
.sw-toggle i { background: #65728a; width: 36px; border-radius: 14px; padding: 3px; }
.sw-toggle i::before { content: ''; display: block; width: 15px; height: 15px; border-radius: 50%; background: #fff; }
.sw-toggle[aria-checked=true] i { background: #ffba62; }
.sw-toggle[aria-checked=true] i::before { margin-left: auto; background: #152133; }
#atc-set .sw-locked {
  width: 100%; text-align: left; display: grid; grid-template-columns: 31% minmax(0,1fr);
  border-radius: 12px; background: #212d3e; font-weight: 450;
}
.sw-locked .sw-town { height: 100%; min-height: 128px; }
.sw-copy { padding: 16px 18px; display: grid; align-content: center; gap: 7px; color: #cee0f4; line-height: 1.45; }
.sw-copy strong, .sw-copy b { display: flex; gap: 7px; align-items: center; }
.sw-copy strong { font-size: 17px; color: #fff; }
.sw-copy b { color: #ffbf6a; margin-top: 5px; }
.sw-copy svg { width: 17px; flex-shrink: 0; }
.sw-copy b svg:first-child { width: 28px; }
.sw-choice span.sw-compact { display: none; }
@media (max-width: 410px) {
  .sw-choice[value=auto] span:first-of-type { display: none; }
  .sw-choice span.sw-compact { display: block; }
}
@media (max-width: 560px) {
  #atc-set .sw-fields { gap: 14px; }
  .sw-options { gap: 4px; }
  .sw-lower { grid-template-columns: 1fr; gap: 12px; }
  .sw-police { display: flex; align-items: center; justify-content: space-between; }
  #atc-set .sw-police h3 { margin: 0; }
  #atc-set .sw-toggle { width: 144px; }
  #atc-set .sw-choice { font-size: clamp(11px,3vw,13px); white-space: normal; }
  .sw-season .sw-town { height: 43px; }
  #atc-set .sw-season .sw-choice[aria-pressed=true]::after { top: 2px; right: 2px; width: 15px; line-height: 15px; font-size: 11px; }
  #atc-set .sw-locked { grid-template-columns: minmax(0,1fr); }
  .sw-locked .sw-town { min-height: 0; height: 88px; }
}
@media (max-height: 540px) and (min-width: 561px) {
  #atc-set .sw-fields { gap: 10px; }
  #atc-set .sw-field h3 { margin-bottom: 5px; font-size: 14px; }
  #atc-set .sw-choice { font-size: 12px; }
  .sw-season .sw-town { height: clamp(35px, 100dvh - 329px, 60px); }
  .sw-season .sw-choice span { padding-block: 4px; }
  #atc-set .sw-weather .sw-choice { padding: 0; }
  .sw-weather .sw-choice svg { width: 19px; height: 19px; display: inline-block; vertical-align: middle; margin: 0 4px 0 0; }
  .sw-options { gap: 5px; }
  .sw-lower { gap: 12px; }
}
@media (min-width: 561px) and (max-height: 360px) {
  #atc-set .sw-fields { gap: 6px; }
  #atc-set .sw-field h3 { margin-bottom: 3px; }
}
`;
