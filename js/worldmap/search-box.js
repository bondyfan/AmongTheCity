export const searchBox = `
  <div class="map-search-backdrop" hidden></div>
  <div class="map-search-box">
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none"
        stroke="currentColor" stroke-width="2" stroke-linecap="round">
      <circle cx="8" cy="8" r="6"/><path d="M12.5 12.5 18 18"/>
    </svg>
    <input id="map-search" type="text" role="combobox" aria-label="Hledat město, ulici nebo místo"
      aria-autocomplete="list" aria-expanded="false" aria-controls="map-search-results"
      placeholder="Město, ulice, místo" autocomplete="off" autocorrect="off" enterkeyhint="search"
      maxlength="100" spellcheck="false">
    <button class="map-search-clear" type="button" aria-label="Vymazat hledání" hidden>✕</button>
    <div class="map-search-menu" hidden>
      <div class="map-search-status" role="status"></div>
      <div id="map-search-results" role="listbox" aria-label="Výsledky hledání" data-scroll></div>
    </div>
  </div>`;

export const searchStyles = `
.map-search-backdrop { position:fixed; inset:0; z-index:2; }
#atc-map .map-search-box {
  position:relative; z-index:3; display:flex; align-items:center; flex:0 1 270px; min-width:155px;
  color:#aec6df; background:#101a2a; border:1px solid #536682; border-radius:10px;
}
#atc-map .map-search-box:focus-within { border-color:#9edfff; box-shadow:0 0 0 2px #9edfff20; }
.map-search-box svg { position:absolute; left:10px; pointer-events:none; }
#atc-map #map-search {
  box-sizing:border-box; width:100%; min-width:0; height:38px; padding:0 34px 0 34px; margin:0;
  background:transparent; color:#f2f7ff; font:500 14px system-ui; outline:none; border:none;
  user-select:text; -webkit-user-select:text; touch-action:manipulation;
}
#atc-map #map-search:placeholder-shown { padding-right:5px; }
#map-search::placeholder { color:#b0bfd5; opacity:1; }
#atc-map .map-search-box .map-search-clear {
  position:absolute; right:0; padding:0; width:34px; border:none; background:none; color:#bbcee9;
}
#atc-map .map-search-box .map-search-clear[hidden] { display:none; }
.map-search-menu {
  position:absolute; top:calc(100% + 6px); left:-1px; min-width:100%; width:min(340px,78vw);
  background:#131e30; color:#f2f6fe; border:1px solid #536682; border-radius:11px;
  box-shadow:0 12px 30px #030b18a8; font:600 14px system-ui; overflow:hidden;
}
.map-search-status { padding:9px 12px; color:#b8cce4; font:500 12px system-ui; }
#map-search-results { max-height:min(56vh,408px); overflow:auto; overscroll-behavior:contain; touch-action:pan-y; }
#map-search-results [role=option] {
  display:flex; align-items:center; justify-content:space-between; gap:9px;
  padding:7px 12px; border-top:1px solid #ffffff0f; cursor:pointer;
}
#map-search-results [aria-selected=true] { background:#294865; color:white; }
#map-search-results [role=option]:hover { background:#365372; }
#map-search-results span { overflow-wrap:anywhere; }
#map-search-results small { display:block; font-size:12px; font-weight:500; color:#bdd1e8; }
#map-search-results div > small { flex:none; }
@media (max-width:880px),(pointer:coarse) {
  #atc-map #map-search { font-size:16px; }
}
@media (max-width:720px) {
  #atc-map .atc-map-head { flex-wrap:wrap; }
  #atc-map .map-search-box { order:1; flex:1 0 208px; }
  #atc-map .atc-map-stat { flex:1 0 115px; order:2; }
  #atc-map .atc-map-close { margin-left:auto; }
}
@media (max-width:415px) {
  #atc-map .atc-map-stat { flex-basis:80px; font-size:11px; }
}
@media (max-height:430px) {
  #map-search-results { max-height:50vh; }
  #map-search-results [role=option] { padding-block:5px; }
}
`;
