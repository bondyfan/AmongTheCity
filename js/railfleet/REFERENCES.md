# Předlohy vozů ve volné hře

Modely vznikají z vlastních průřezů, panelů a materiálů v Three.js. Fotografie sloužily jako podklady pro tvar, nátěr a uspořádání. Hra z těchto webů nic nestahuje.

| Souprava | Řazení a technické údaje | Vizuální podklady |
| --- | --- | --- |
| ComfortJet | [ČD, schéma devíti vozů a vybavení](https://www.ceskedrahy.cz/sites/default/files/2024-04/Prezentace_ComfortJet.pdf), [délka přibližně 237 m](https://www.ceskedrahy.cz/tiskove-centrum/tiskove-zpravy/comfortjety-prebiraji-vladu-na-berlinerech), [Vectron řady 384](https://www.ceskedrahy.cz/predani-50-Vectronu-rady-384) | [Čelní vůz](https://www.bahnbilder.de/1200/wagen-nr-80-90-019-1-evn-1382550.jpg), [boční nátěr](https://ekonomickydenik.cz/praha-berlin-comfortjety-ceske-drahy/), [sedadla a police](https://cycling-on-rails.com/train-bicycle-guide/czechia/) |
| Modrý railjet ČD | [Železničář 6/2024, strana 17](https://zeleznicar.cd.cz/assets/zeleznicar/zeleznicar_06_2024.pdf#page=17), [Afmpz 890](https://www.atlasvozu.cz/rada/cd/229-Afmpz890.html), [Bmpz 891](https://www.atlasvozu.cz/rada/cd/231-Bmpz891.html) | [Čelo řídicího vozu](https://1gr.cz/fotky/lidovky/17/111/org/MCT55c011_123336_10444001.jpg), [Taurus](https://g.denik.cz/43/97/railjet-2022-02.jpg), [interiér druhé třídy ČD](https://www.cd.cz/assets/nase-vlaky/railjet/cd-railjet/2-trida-railjet-cd_3.jpg) |
| Pendolino 680 | [Atlas lokomotiv, řazení a rozměry](https://www.atlas.zelpage.cz/loko-680.html), [K-report, délky a převisy](https://www.k-report.net/koridory/provoz2a.htm) | [Profil a nátěr](https://www.hochgeschwindigkeitszuege.com/tschechien/cd-baureihe-680.php), [detail čela](https://i0.wp.com/mb-drive-services.com/wp-content/uploads/2020/08/Pendolino-681-003-Olomouc-front-view.jpg), [interiér po modernizaci](https://ct24.ceskatelevize.cz/clanek/domaci/modernizovane-pendolino-ma-nove-sedacky-prvni-trida-uz-neni-totez-co-druha-90545) |
| Rychlík ČD | [ŽelPage, R 870 Svitava, grafikon 2022](https://www.zelpage.cz/razeni/22/vlaky/cd-870), řada 362 a sedm osobních vozů | [Nátěr lokomotivy 362](https://trainphotosczech.blogspot.com/2021/03/najbrt-laky-stroju-cd-1-elektricke.html), [kupé Bee 238](https://www.vlakemjednoduse.cz/popis-vozu/bee-238/) |
| RegioJet | [ŽelPage, RJ 1031, grafikon 2019](https://www.zelpage.cz/razeni/19/trasa-vlaku/rj-1031), řada 193 a pět osobních vozů | [Vectron 193 205-2 z boku](https://www.rail-pictures.com/1200/regiojet-193-205-2-siemens-vectron-31256.jpg), [čelo a rozsvícená světla v Praze](https://bahnbilder.ch/34777), [nátěr a dveře Bmpz](https://commons.wikimedia.org/wiki/File:Regiojet_Astra_Bmpz_013_Praha_Smichov_01.jpg), [Bmz Standard](https://www.vlakemjednoduse.cz/popis-vozu/regiojet-bmz-28-91/), [Relax](https://www.zelpage.cz/news_n/regiojet_ampz_relax.jpg) |

Podobu výdeje a stolků doplňují [fotografie jídelního vozu ComfortJet](https://www.verliebt-in-tschechien.de/neuer-speisewagen/) a [bistra railjetu](https://www.bahnreiseberichte.de/023-Adria/23-166Railjet-Bistro.JPG).

## Co je přizpůsobené hře

- Řazení představují konkrétní varianty. Čísla a nápisy jsou ilustrační. Skutečné nasazení se mění podle tratě a grafikonu.
- Rozměry jsou v metrech. U ComfortJetu rozdělujeme přibližnou délku mezi řídicí a vložené vozy. U řady 680 dávají uváděné délky 2 × 27,65 a 5 × 25,90 dohromady 184,80 m. K oběma čelům přidáváme po 0,25 m na spřáhla pro celkových 185,30 m. Rozvor, šířky a převisy u ostatních typů jsou podle možností sjednocené po skupinách.
- Hráč využívá původní výšku podlahy 0,765 m nad kolejí, průchozí střed a otvor dveří 1,5 m. Z toho vycházejí i schůdky, počty a polohy dveří, polohy příček a řad sedadel. Kupé mají kvůli kolizím středový průchod. Bistro, rodinná část a stojany na kola jsou vizuální vybavení.
- Sběrače mají pevně zvolenou pracovní polohu. Čelní světla a cílové tabule se mění při obratu. Vozy se bez přepřahu pohybují oběma směry.
- RegioJet používá samostatný profil obou kabin řady 193. Polohy oken, světel a popisů jsou odhadem z fotografií. Osobní vozy sdílejí barevné členění podle Bmpz. Ve WebGPU se na vnější straně skla odráží okolí, ze sedadel zůstává výhled ven.
- Vzdálený model zachovává obrys, kabiny, nátěr a světla. Plná skříň se zapíná do 100 m a vypíná nad 118 m, vybavení interiéru využívá hranice 51 a 62 m od středu vozu. Geometrie se sdílejí podle varianty.
