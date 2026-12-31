// ---- Main menu stylesheet ----
// Kept out of js/menu.js so the menu's logic stays readable. The look: the
// painted dusk town (js/menubg.js) fills the screen, the title rises letter by
// letter with a slow sheen running through it, and the controls sit on one
// frosted glass card, so the town stays visible behind them. Only system fonts:
// the game ships no font files.

export const MENU_CSS = `
#atc-menu {
  position: fixed; inset: 0; z-index: 15; overflow: hidden;
  color: #f3eee6; text-align: center;
  font-family: 'Avenir Next','Segoe UI',system-ui,-apple-system,sans-serif;
  background: #0a0c1a;
  transition: opacity 0.65s ease;
}
#atc-menu.atc-menu-out { opacity: 0; pointer-events: none; }
body:has(#atc-menu:not(.atc-menu-out)) #atc-gear { top: 13px; right: 16px; }
.atc-menu-scene {
  position: absolute; inset: 0; width: 100%; height: 100%; display: block;
  transform-origin: 52% 70%;
  transition: transform 0.9s cubic-bezier(.2,.7,.2,1), filter 0.9s ease;
  animation: atc-scene-in 2.4s cubic-bezier(.2,.7,.2,1) both;
}
#atc-menu.atc-menu-out .atc-menu-scene { transform: scale(1.14); filter: blur(3px) brightness(1.2); }
@keyframes atc-scene-in { from { transform: scale(1.08); filter: brightness(0.3); } to { transform: none; filter: none; } }
/* a darker band behind the controls so the text never fights the sky */
.atc-menu-shade {
  position: absolute; inset: 0; pointer-events: none;
  background: radial-gradient(ellipse 60% 55% at 50% 42%, rgba(6,7,18,0.55), rgba(6,7,18,0) 70%);
}
.atc-menu-inner {
  position: relative; z-index: 1; height: 100%; box-sizing: border-box;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  padding: 24px 16px 96px;
}
.atc-menu-chip {
  position: absolute; top: 16px; left: 16px; z-index: 2;
  display: flex; align-items: center; gap: 8px; padding: 7px 13px;
  font-size: 12.5px; letter-spacing: 1.5px; text-transform: uppercase;
  color: #f6e7cf; background: rgba(12,14,30,0.5); border: 1px solid rgba(255,255,255,0.12);
  border-radius: 999px; backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px);
  animation: atc-fade 1s 1.2s both;
}
.atc-menu-chip i { width: 7px; height: 7px; border-radius: 50%; background: #ffb347;
  box-shadow: 0 0 10px #ffb347; animation: atc-blink 2.4s ease-in-out infinite; }
.atc-menu-kicker {
  font-size: 12px; letter-spacing: 5px; text-transform: uppercase; color: #ffcf96;
  margin-bottom: 14px; animation: atc-fade 1s 0.2s both;
}
.atc-menu-title {
  margin: 0; line-height: 0.95; font-weight: 800;
  font-size: clamp(26px, 8.2vw, 104px); letter-spacing: clamp(1px, 0.8vw, 12px);
  filter: drop-shadow(0 6px 30px rgba(255,150,80,0.35)) drop-shadow(0 2px 2px rgba(0,0,0,0.6));
  white-space: nowrap;
}
.atc-menu-title .w { display: inline-block; margin: 0 0.16em; }
.atc-menu-title .l {
  display: inline-block; color: transparent;
  background-image: linear-gradient(110deg, #f4c98f 0%, #fff6e8 30%, #ffffff 48%, #fff6e8 66%, #f0b979 100%);
  background-size: 320% 100%; background-position: 100% 0;
  -webkit-background-clip: text; background-clip: text;
  animation: atc-letter 1s cubic-bezier(.2,.8,.2,1) both, atc-sheen 7s ease-in-out infinite;
  animation-delay: calc(var(--i) * 55ms + 0.3s), calc(var(--i) * 70ms + 2.2s);
}
@keyframes atc-letter {
  from { opacity: 0; transform: translateY(0.45em) scale(0.9); filter: blur(10px); }
  to { opacity: 1; transform: none; filter: none; }
}
@keyframes atc-sheen { 0%, 55% { background-position: 100% 0; } 85%, 100% { background-position: 0% 0; } }
.atc-menu-sub {
  display: flex; align-items: center; gap: 16px; margin: 14px 0 34px;
  font-size: clamp(13px, 1.6vw, 17px); letter-spacing: 8px; text-transform: uppercase;
  color: #ffe2bd; animation: atc-fade 1.2s 1s both;
}
.atc-menu-sub::before, .atc-menu-sub::after {
  content: ''; width: clamp(30px, 8vw, 90px); height: 1px;
  background: linear-gradient(90deg, rgba(255,210,160,0), rgba(255,210,160,0.8));
}
.atc-menu-sub::after { transform: scaleX(-1); }
.atc-menu-card {
  width: min(480px, 100%); box-sizing: border-box; padding: 18px;
  background: rgba(14,16,34,0.52); border: 1px solid rgba(255,255,255,0.13);
  border-radius: 20px; backdrop-filter: blur(16px) saturate(140%); -webkit-backdrop-filter: blur(16px) saturate(140%);
  box-shadow: 0 30px 80px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.08);
  animation: atc-rise 1s 1.1s cubic-bezier(.2,.8,.2,1) both;
}
@keyframes atc-rise { from { opacity: 0; transform: translateY(26px); } to { opacity: 1; transform: none; } }
@keyframes atc-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes atc-blink { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
.atc-name-row { margin: 14px 0 0; padding-top: 14px; border-top: 1px solid rgba(255,255,255,.13); text-align: left; }
.atc-name-label { display: block; font-size: 11px; letter-spacing: 2.5px; text-transform: uppercase;
  color: #c9b9a4; margin: 0 0 6px 4px; }
.atc-menu-name {
  display: block; width: 100%; box-sizing: border-box; padding: 12px 16px; text-align: left;
  font: inherit; font-size: 17px; font-weight: 600; letter-spacing: 1px;
  color: #fff3e0; background: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.14); border-radius: 12px; outline: none;
  /* body sets user-select:none and touch-action:none for the canvas; a text
     field needs both back or a phone cannot place a caret in it */
  user-select: text; -webkit-user-select: text; touch-action: manipulation;
  transition: background 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
}
.atc-menu-name::placeholder { color: #9b8f86; font-weight: 400; }
.atc-menu-name:focus { background: rgba(255,255,255,0.1); border-color: rgba(255,190,120,0.7);
  box-shadow: 0 0 0 4px rgba(255,170,90,0.15); }
.atc-menu-name.name-missing { border-color: #ff6b5b; animation: atc-name-shake 0.3s; }
@keyframes atc-name-shake { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-6px); } 75% { transform: translateX(6px); } }
.atc-name-note { margin: 6px 0 0 4px; font-size: 12px; opacity: 0.8; transition: color 0.15s ease, opacity 0.15s ease; }
.atc-name-row.miss .atc-name-note { color: #ff9a8d; opacity: 1; }
.atc-menu-btn {
  position: relative; overflow: hidden; display: block; width: 100%; margin: 10px 0; padding: 15px 18px;
  font: inherit; font-size: 18px; font-weight: 700; letter-spacing: 1px; text-align: center;
  color: #fff; cursor: pointer; border-radius: 14px;
  background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.16);
  transition: transform 0.15s ease, background 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
}
.atc-menu-btn:hover:not(:disabled) { transform: translateY(-2px); background: rgba(255,255,255,0.12); border-color: rgba(255,255,255,0.3); }
.atc-menu-btn:active:not(:disabled) { transform: translateY(0); }
.atc-menu-btn:focus-visible, .atc-menu-new:focus-visible { outline: 2px solid #ffc27a; outline-offset: 3px; }
.atc-menu-btn:disabled { opacity: 0.5; cursor: default; }
.atc-menu-btn small { display: block; font-size: 12.5px; font-weight: 500; letter-spacing: 0.3px; opacity: 0.85; margin-top: 4px; }
/* Shared with the character creator. */
.atc-menu-btn.primary {
  border: 0; text-shadow: 0 1px 2px rgba(80,20,10,0.45);
  background: linear-gradient(135deg, #ffb347 0%, #ff7f3f 50%, #e5485f 100%);
  box-shadow: 0 10px 30px rgba(255,120,70,0.35), inset 0 1px 0 rgba(255,255,255,0.35);
  animation: atc-glow 3.2s ease-in-out infinite 2.5s;
}
.atc-menu-btn.primary:hover:not(:disabled) {
  background: linear-gradient(135deg, #ffc160 0%, #ff8c4c 50%, #ee5468 100%);
  box-shadow: 0 16px 40px rgba(255,120,70,0.5), inset 0 1px 0 rgba(255,255,255,0.4);
}
.atc-menu-btn.primary::after {
  content: ''; position: absolute; top: 0; bottom: 0; left: -60%; width: 40%;
  background: linear-gradient(100deg, rgba(255,255,255,0), rgba(255,255,255,0.45), rgba(255,255,255,0));
  transform: skewX(-20deg); animation: atc-shine 4.5s ease-in-out infinite 2s;
}
@keyframes atc-shine { 0%, 70% { left: -60%; } 100% { left: 130%; } }
@keyframes atc-glow { 0%, 100% { box-shadow: 0 10px 30px rgba(255,120,70,0.35), inset 0 1px 0 rgba(255,255,255,0.35); }
  50% { box-shadow: 0 10px 44px rgba(255,140,80,0.6), inset 0 1px 0 rgba(255,255,255,0.35); } }
.atc-mp-status::before {
  content: ''; display: inline-block; width: 7px; height: 7px; margin-right: 7px; border-radius: 50%;
  background: #7d7f8f; vertical-align: 1px;
}
.atc-menu-btn.online .atc-mp-status::before { background: #5ee08a; box-shadow: 0 0 8px #5ee08a; animation: atc-blink 1.6s ease-in-out infinite; }
.atc-modes, .atc-resets {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px;
}
.atc-modes .atc-mode {
  display: flex; flex-direction: column; align-items: flex-start; justify-content: flex-start;
  box-sizing: border-box; margin: 0; padding: 16px; text-align: left; letter-spacing: 0;
  color: #28170e; font-size: 22px; font-weight: 750; line-height: 1.12;
  text-shadow: none; border: 1px solid #fff4; box-shadow: inset 0 1px 0 #fff4, 0 5px 16px #0c0a1838;
  animation: none;
}
.atc-modes .atc-mode svg { width: 27px; height: 27px; margin-bottom: 14px; }
.atc-modes .atc-mode::after {
  content: ''; position: absolute; top: 24px; right: 19px; left: auto; width: 8px; height: 8px;
  background: none; border: solid currentColor; border-width: 2px 2px 0 0;
  transform: rotate(45deg); opacity: .8; animation: none;
}
.atc-modes .atc-mode small { font-size: 13px; font-weight: 550; letter-spacing: 0; line-height: 1.3; margin-top: 6px; }
.atc-modes .atc-mode.primary { background: linear-gradient(130deg, #ffdb93, #ffa36d); }
.atc-modes .atc-mode.free { background: linear-gradient(130deg, #9be9dc, #65c7d7); color: #092b35; }
.atc-modes .atc-mode.primary:hover:not(:disabled) { background: linear-gradient(130deg, #ffe7b0, #ffb082); box-shadow: 0 6px 22px #fe914841; }
.atc-modes .atc-mode.free:hover:not(:disabled) { background: linear-gradient(130deg, #b2f6e8, #7ad7e7); box-shadow: 0 6px 22px #6acbe038; }
.atc-mode:focus-visible { outline: 2px solid white; }

.atc-lobby .mp-page { display:grid; gap:14px; padding: 6px 0 16px; }
.atc-lobby p, .mp-place { margin: 0 0 6px; font-size: 15px; color:#ded9e3; line-height:1.5; }
.atc-lobby .mp-profile { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:6px; }
.atc-lobby .mp-profile strong { font-size:18px; }
.atc-lobby .mp-premium {
  display:flex; align-items:center; gap:10px; padding:12px 14px; cursor:pointer;
  background:#ffffff08; border:1px solid #ffffff30; border-radius:14px; color:inherit; font:inherit;
  text-align:left; font-size:15px; line-height:1.3;
}
.mp-premium span { margin-left:auto; font-size:13px; color:#d5d6e5; }
.mp-premium::after {
  content:''; flex:none; width:42px; height:24px; border-radius:20px;
  background:radial-gradient(circle at 12px 50%,#fff 8.5px,transparent 9.5px) #66697c;
}
.atc-lobby .mp-premium[aria-checked=true] { border-color:#8ce2de88; background:#81dedb14; }
.mp-premium[aria-checked=true] span { color:#9deee4; }
.mp-premium[aria-checked=true]::after {
  background:radial-gradient(circle at 30px 50%,#103334 8.5px,transparent 9.5px) #90e9db;
}
.mp-premium:focus-visible { outline:2px solid #ffbd86; outline-offset:3px; }
.atc-lobby .mp-link { background:none; font:inherit; font-size:13px; color:#d5d6e5; border:none; padding:5px 0; cursor:pointer; text-decoration:underline; text-underline-offset:3px; }
.atc-lobby .mp-world { display:grid; gap:7px; text-align:left; padding:16px; color:inherit; cursor:pointer; border-radius:15px; font:inherit; font-size:14px; line-height:1.45; }
.atc-lobby .mp-world.relaxed { background:#17363d; border:1px solid #599792; }
.atc-lobby .mp-world.relaxed strong { color:#9be9dc; }
.atc-lobby .mp-world.realistic { background:#402f32; border:1px solid #af775d; }
.atc-lobby .mp-world.realistic strong { color:#ffcb98; }
.atc-lobby .mp-world small { font-size:12px; font-weight:650; }
.atc-lobby .mp-world:disabled { opacity:.5; cursor:default; }
.atc-lobby .mp-world.mp-locked { opacity:1; background:#242637; border-color:#ffffff30; color:#c3c4d2; }
.atc-lobby .mp-world.mp-locked strong { color:#ded9e3; }
.atc-lobby .mp-locked small {
  display:inline-flex; align-items:center; gap:7px; padding:4px 10px;
  border-radius:20px; background:#ffca8820; color:#ffd09a;
}
.atc-lobby .mp-locked small::before {
  content:''; width:10px; height:8px; border-radius:2px; margin-top:4px;
  background:currentColor; box-shadow:0 -4px 0 -2px #3f3b40, 0 -5px 0 -1px currentColor;
}
.atc-lobby .mp-world:hover:not(:disabled) { filter:brightness(1.2); }
.atc-lobby .mp-note:not(:empty) { font-size:14px; margin-bottom:12px; color:#ffd2a9; }
.atc-lobby .atc-menu-name { box-sizing:border-box; margin:4px 0 12px; }
.atc-lobby .mp-google { min-height:42px; }
.atc-pn-back.atc-cities {
  background: #070918ad; backdrop-filter: blur(9px); -webkit-backdrop-filter: blur(9px);
}
.atc-cities .atc-pn {
  width: min(494px, 100%); box-sizing: border-box; border: 1px solid #ffffff30;
  border-radius: 22px; background: linear-gradient(155deg,#29283e,#16182b);
  color: #fff3e0; font-family: 'Avenir Next','Segoe UI',system-ui,sans-serif;
}
.atc-cities .atc-pn-head { border: 0; padding: 18px 20px 4px; }
.atc-cities .atc-pn-head h2 { font-size: 23px; letter-spacing: 0; font-weight: 750; }
.atc-cities .atc-pn-close { background: #ffffff0b; border-color: #ffffff28; border-radius: 50%; }
.atc-cities .atc-pn-close:hover { background: #ffffff25; }
.atc-cities .atc-pn-body { padding: 12px 20px 20px; }
.atc-play-rules {
  display: grid; grid-template-columns: auto 1fr; gap: 3px 11px; align-items: center;
  margin-bottom: 14px; padding: 12px 14px; border: 1px solid #ffffff22; border-radius: 14px;
  background: #ffffff08; text-align: left; cursor: pointer; font-size: 15px; line-height: 1.35;
}
.atc-play-rules input { width: 19px; height: 19px; margin: 0; cursor: pointer; accent-color: #93ebdf; color-scheme: dark; }
.atc-play-rules span { grid-column: 2; color: #d3d5e4; font-size: 13px; }
.atc-play-rules:hover, .atc-play-rules:focus-within { border-color: #8ce2de; }
.atc-play-rules:has(:checked) { background: #81dedb14; border-color: #8ce2de; }
.atc-play-rules:has(:checked) strong { color: #9deee4; }
.atc-city-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.mp-resume {
  display: grid; gap: 4px; position: relative; width: 100%; margin: 4px 0 14px;
  padding: 14px 36px 14px 16px; border: 1px solid #8ce2de; border-radius: 14px;
  background: linear-gradient(120deg, #a4efdf, #76d2d7); color: #0c3038;
  text-align: left; font: inherit; font-size: 16px; cursor: pointer;
}
.mp-resume small { font-size: 13px; font-weight: 500; }
.mp-resume:hover { filter: brightness(1.08); }
.mp-resume::after {
  content: ''; position: absolute; right: 18px; top: calc(50% - 5px);
  width: 9px; height: 9px; border: solid currentColor; border-width: 2px 2px 0 0; transform: rotate(45deg);
}
.atc-city, .atc-resume-position {
  position: relative; padding: 0; overflow: hidden; border-radius: 14px; cursor: pointer;
  font: inherit; background: #171a30; color: #fff5ea; border: 1px solid #ffffff30; text-align: left;
}
.atc-city svg { display: block; width: 100%; height: auto; margin-bottom: -1px; }
.atc-city-label {
  display: flex; justify-content: space-between; align-items: center; padding: 6px 15px 13px;
  font-size: 18px; font-weight: 700;
}
.atc-city-label::after {
  content: ''; width: 7px; height: 7px; border: solid #8ce2de; border-width: 2px 2px 0 0;
  transform: rotate(45deg);
}
.atc-city-tag {
  position: absolute; top: 8px; left: 8px; padding: 3px 8px; font-size: 12px; font-weight: 650;
  border-radius: 99px; color: #0e2e34; background: #9deee4;
}
.atc-resume-position { width: 100%; margin-top: 12px; padding: 12px; color: #9deee4; text-align: center; }
.atc-city:hover, .atc-resume-position:hover { border-color: #8ce2de; color: #9deee4; }
.atc-cities button:focus-visible { outline: 2px solid #8ce2de; outline-offset: 2px; }
@media (max-width: 410px) {
  .atc-cities .atc-pn-head { padding: 13px 12px 0; }
  .atc-cities .atc-pn-body { padding: 12px; }
  .atc-play-rules { padding: 10px; gap: 4px 8px; margin-bottom: 10px; }
  .atc-play-rules span { font-size: 12px; }
  .atc-city-grid { gap: 9px; }
  .atc-city-label { font-size: 16px; padding: 6px 10px 11px; }
  .atc-city-tag { font-size: 10px; top: 5px; left: 5px; }
}
/* Character creator options. */
.atc-place-opt {
  flex: 1; appearance: none; border: 0; cursor: pointer; font: inherit; font-size: 14px; font-weight: 600;
  letter-spacing: 0.5px; color: #e6dccd; padding: 7px 10px; border-radius: 999px; background: none;
  transition: background 0.15s ease, color 0.15s ease;
}
.atc-place-opt:hover { color: #fff3e0; background: rgba(255,255,255,0.08); }
.atc-place-opt[aria-checked="true"] { color: #2a140c; background: linear-gradient(135deg, #ffd59a, #ffb067);
  box-shadow: 0 2px 10px rgba(255,150,80,0.35); }
.atc-place-opt:focus-visible { outline: 2px solid #ffc27a; outline-offset: 2px; }
.atc-resets button { margin: 9px 0 0; padding: 5px; color: #f0dfc8; }
.atc-resets button:last-child { grid-column: 2; }
.atc-menu-btn.atc-multi {
  display: flex; justify-content: space-between; align-items: center; gap: 8px;
  font-size: 16px; letter-spacing: .3px; margin-bottom: 0; padding: 13px 16px;
}
.atc-multi .atc-mp-status { font-size: 12px; text-align: right; margin: 0; }
.atc-account {
  display: flex; width: 100%; gap: 12px; align-items: center; padding: 11px 12px; margin: 10px 0 0;
  text-align: left; font: inherit; color: #fff3e0; cursor: pointer; border-radius: 14px;
  background: #10152a66; border: 1px solid #ffffff25;
}
.atc-account:not(:disabled):hover { background: #ffffff19; }
.atc-account:focus-visible { outline: 2px solid #ffc27a; outline-offset: 3px; }
.atc-account > svg { width: 34px; flex: none; padding: 6px; background: #ffffff12; border-radius: 50%; }
.atc-account.signed > svg { color: #97f1dc; background: #66efcd20; }
.atc-account strong, .atc-account small { display: block; }
.atc-account strong { font-size: 15px; }
.atc-account small { margin-top: 3px; font-size: 12px; line-height: 1.35; color: #dedbe3; }
.atc-account i { width: 18px; flex: none; margin-left: auto; opacity: .8; }
.atc-account svg { display: block; }
@media (max-width: 420px) {
  .atc-menu-chip { left: 10px; font-size: 10px; letter-spacing: 1px; gap: 5px; padding: 8px; }
}
@media (max-width: 480px) {
  .atc-menu-card { padding: 13px; }
  .atc-modes, .atc-resets { gap: 8px; }
  .atc-modes .atc-mode { padding: 12px 10px; font-size: clamp(16px,5vw,20px); }
  .atc-modes .atc-mode small { font-size: 12px; }
  .atc-modes .atc-mode svg { width: 23px; height: 23px; margin-bottom: 12px; }
  .atc-modes .atc-mode::after { top: 19px; right: 14px; }
  .atc-menu-btn.atc-multi { padding: 12px 10px; }
}
.atc-menu-new {
  appearance: none; background: none; border: 0; cursor: pointer; font: inherit;
  font-size: 13px; color: #c9b9a4; padding: 4px 10px; margin: -2px 0 2px;
  text-decoration: underline; text-underline-offset: 3px;
}
.atc-menu-new:hover { color: #ffe2bd; }
.atc-menu-foot {
  position: absolute; left: 0; right: 0; bottom: 14px; z-index: 1; padding: 0 16px;
  font-size: 12px; color: rgba(243,238,230,0.7); line-height: 1.9; animation: atc-fade 1s 1.8s both;
}
.atc-menu-foot kbd {
  display: inline-block; min-width: 18px; padding: 1px 7px; margin: 0 3px 0 0;
  font: 600 11px/1.6 'Avenir Next','Segoe UI',system-ui,sans-serif; color: #fff3e0;
  background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.18); border-bottom-width: 2px; border-radius: 6px;
}
.atc-menu-foot .sep { opacity: 0.35; margin: 0 6px; }
.atc-menu-credit { font-size: 10.5px; opacity: 0.5; letter-spacing: 0.3px; }
@media (max-width: 600px), (max-height: 560px) {
  .atc-menu-keys { display: none; }
  .atc-menu-kicker { font-size: 10.5px; letter-spacing: 3px; }
  .atc-menu-title { font-size: clamp(24px, 8.6vw, 60px); letter-spacing: 1px; }
  .atc-menu-sub { margin-bottom: 22px; }
  .atc-menu-inner { padding-bottom: 56px; }
}
@media (max-height: 790px) {
  #atc-menu { overflow-y: auto; touch-action: pan-y; }
  .atc-menu-inner { height: auto; min-height: 100%; padding: 48px 12px 20px; }
  .atc-menu-foot { position: relative; bottom: auto; padding: 0 15px 12px; }
}
@media (prefers-reduced-motion: reduce) {
  #atc-menu *, #atc-menu *::before, #atc-menu *::after { animation: none !important; transition: none !important; }
  .atc-menu-title .l { background-position: 50% 0; }
}
`;
