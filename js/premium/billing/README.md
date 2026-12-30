# Premium v místním testovacím režimu

Bez místní konfigurace zůstává přihlášení hry beze změny. Server přijímá jen místní origin a testovací klíč Stripe. Klient nemá přepínač pro udělení Premium. Kód není připojený k nasazeným funkcím. Samotné spuštění testů nezakládá nic ve Stripe.

## Místní ověření bez klíčů

Z kořene projektu nejprve ověř kapacitu přes `"$HOME/.local/bin/atc-heavy" --status`. Pro větší ověření při dostupné kapacitě spusť každý příkaz zvlášť. Druhý vyžaduje cestu v `ATC_MINIFLARE` k již nainstalovanému balíčku Miniflare 4 nebo 5. Bez něj se pouze test prostředí Workers přeskočí.

```sh
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=512 --test --test-concurrency=1 tests/premium-billing.test.mjs tests/premium-billing-client.test.mjs tests/premium-billing-dev.test.mjs
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=512 --test --test-concurrency=1 tests/premium-billing-worker.test.mjs
```

`tests/premium-billing-fixture.mjs` zachytí každý dotaz na Stripe i na účet. Podepisuje testovací události nezávisle přes Node HMAC. Worker používá Web Crypto, stejný handler a účetní proxy hry. V testu je služba účtů simulovaná včetně kontroly cookie. Reálné ověření Google ani skutečnou platební stránku tyto testy neprovádějí.

## Volitelné propojení se sandboxem

Vyžaduje samostatně povolenou práci se Stripe sandboxem a oddělený místní server účtů. Následující hodnoty patří pouze do prostředí serveru před spuštěním Vite. Nikdy je nedávej do klientských proměnných VITE_*, repozitáře, URL nebo logu.

| Proměnná | Význam |
| --- | --- |
| ATC_PREMIUM_ORIGIN | Přesný origin místní hry bez cesty, např. `http://localhost:5180`. |
| ATC_PREMIUM_ACCOUNTS | Jiný místní origin testovacího account Workeru, např. `http://127.0.0.1:8787`. |
| STRIPE_SECRET_KEY | Pouze tajný klíč sandboxu s předponou sk_test_. |
| STRIPE_WEBHOOK_SECRET | Podpisové tajemství daného testovacího endpointu nebo jeho lokálního přeposílání s předponou whsec_. |
| STRIPE_PRICE_MONTHLY | ID jedné testovací opakované ceny 9 900 haléřů za měsíc. |
| STRIPE_PORTAL_CONFIGURATION | ID testovací konfigurace bpc_ se zrušením na konci období, bez změn tarifu. Povol změnu platební metody pro nápravu nezaplacené obnovy. |

1. Spusť místní account Worker hry s jeho vlastním testovacím ověřením Google. Pro vlastní izolované scénáře viz `server-city/worker/test/social-fixture.mjs`. Zachovej kontrolu hostitelské HttpOnly cookie `__Secure-atc` s Path=/account. Použij prohlížeč, který dovolí Secure na localhost, nebo místní HTTPS.
2. Jediná cena je 99 Kč měsíčně. Nastav měnu CZK, jeden kus, fixní sazbu za jednotku a interval jednoho měsíce. Nepoužívej zkušební období, kredity, slevy, změny tarifu v portálu ani měnový přepočet. Tento úzký test vyžaduje úhradu celé částky. Používá standardní hostované adresy Stripe.
3. Pro místní Vite nastav obě ATC proměnné a všechny čtyři proměnné Stripe. Místní plugin obsluhuje původní účet přes stejnou proxy a vrátí `premiumBilling: "test"` až u ověřeného profilu. Ostatní instalace tuto vlastnost nemají. Nepouštěj nad stejným úložištěm více místních Vite serverů najednou. Jeden soubor na hráče je v `~/.local/state/among-the-city/stripe-test/`. Obsahuje ID zákazníka, stav, poslední ID událostí a případně rozpracovaný Checkout, bez URL relace a bez údajů karty. Zachovej jej mezi restarty a nesdílej mezi sandboxy.
4. Izolovaný Worker lze místo Vite adaptéru spustit v testovacím prostředí z `js/premium/billing/worker.js`. Potřebuje `GAME_ORIGIN` místo ATC_PREMIUM_ORIGIN, lokální službu účtů ve vazbě `GAME_ACCOUNTS`, případně `ACCOUNT_ORIGIN` pro lokální URL, čtyři proměnné Stripe a vazbu `PREMIUM_ACCOUNTS` na SQLite Durable Object `PremiumAccount`. Pro spuštění na stejném originu zajisti směrování níže uvedených tras. Příklad je v testu Workeru. Obě úložiště jsou samostatná.
5. Přeposílej pouze testovací snapshot události na `/stripe/webhook`. Výčet v `webhook.js` zahrnuje Checkout, vytvoření, změnu, pozastavení, obnovení a zrušení předplatného i zaplacení a selhání faktury. Kontroluj skutečný návrat do menu, nové přihlášení, obnovu, zrušení na konci období, zamítnutou platbu a návrat po opravě karty. Ověř také hostitele soukromého světa na dvou testovacích účtech.

## Protokol a důvěra

Všechny cesty jsou POST. Účtové požadavky vyžadují původní Origin, JSON a cookie. Server sám ověřuje relaci proti `/account/profile`. Pole uid v požadavku pouze detekuje změnu účtu. Odlišné uid znamená HTTP 409. Bez relace server vrátí 401, při nedostupnosti Stripe 503. Odpovědi se neukládají do cache.

| Cesta | Tělo | Výsledek |
| --- | --- | --- |
| /account/premium/status | `{uid}` | `{uid, mode, serverTime, active, plan, expiresAt, cancelAtPeriodEnd, checkoutAvailable, portalAvailable}`. Časy jsou Unix v ms. |
| /account/premium/checkout | `{uid, plan}` | Pouze `monthly`. `{uid, mode, url}` pro Checkout. |
| /account/premium/portal | `{uid}` | Dočasná adresa portálu zákazníka přihlášeného hráče. |
| /stripe/webhook | Původní bajty a hlavička Stripe-Signature | Testovací HMAC SHA-256, tolerance 300 s, poté nové načtení stavu. |

Klient pouze zobrazuje stav. Obnovuje jej po ověření profilu, při návratu do karty a po čtyřech minutách. Aktivní oprávnění platí nejdéle pět minut od kontroly a nejdéle do konce zaplaceného období. Při chybě nebo odhlášení přístup ihned zaniká. Změny stavu neodstraňují uložené hry. Přesměrování po zavření nabídky nebo změně účtu se zahodí. Serverové operace používají `await verifiedPremium(env, uid)` z `entitlement.js` s identitou ověřenou serverem. Každá kontrola aktivního zákazníka znovu načte Stripe. Při výpadku, jiném zákazníkovi, neplatném období, nezaplacení nebo více souběžných předplatných nárok nevznikne.

Opakování Checkoutu používá uložený klíč idempotence a otevřenou relaci. Při změně ID měsíční ceny se nejprve ukončí stará otevřená relace. Aktivní, pozastavené nebo nezaplacené předplatné blokuje další Checkout. Návrat ze Stripe sám o sobě nic neodemyká. Každý účet zpracovává požadavky postupně. Posledních 256 zpracovaných ID událostí je ve stejném zápisu jako stav. I starší nebo jinak seřazená událost jen vyvolá čerstvé ověření. Pořadí neurčuje datum události.

## Podklady a hranice

Backend používá Stripe API `2025-03-31.basil` a konec období z položky předplatného. Viz [změna časů položek](https://docs.stripe.com/changelog/basil/2025-03-31/deprecate-subscription-current-period-start-and-end), [Checkout](https://docs.stripe.com/api/checkout/sessions/create), [portál](https://docs.stripe.com/api/customer_portal/sessions/create), [idempotence](https://docs.stripe.com/api/idempotent_requests), [podpis a pořadí webhooků](https://docs.stripe.com/webhooks) a [stav úhrady](https://docs.stripe.com/billing/subscriptions/webhooks). Workers používají [Web Crypto](https://developers.cloudflare.com/workers/runtime-apis/web-crypto/), [RPC](https://developers.cloudflare.com/durable-objects/best-practices/create-durable-object-stubs-and-send-requests/) a [SQLite storage](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/).

Před případným nasazením zbývá samostatné rozhodnutí o produkční infrastruktuře, omezení četnosti požadavků, přístupu při refundaci nebo sporu a postupu při smazání profilu. Smazaný profil dostane při novém založení jiné uid. Samotné smazání herního účtu neukončuje předplatné ve Stripe. V testu nejdřív zruš členství přes portál. Prodej za skutečné peníze zde není zapojený.
