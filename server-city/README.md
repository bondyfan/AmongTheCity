# Among The City: co-op server

The production Worker hosts two isolated Durable Objects, `relaxed` and
`realistic`. Each has its own players, game events, wreckage and clock.
The game runs locally. Nearby clients reconcile moving vehicles, walkers and
bicycles with the longest-connected player in their area up to five times per
second. The server stamps sender identity and join order, and confines those
events to the sender's region and surroundings. Only existing schedule keys
and generations can be corrected. This is multiplayer reconciliation, not
a server-side physics simulation.

The same room and protocol logic runs on two hosts:

| host | where | what for |
|------|-------|----------|
| Cloudflare Worker + Durable Object | `worker/` | **the live server**, `https://among-the-city-coop.digifycz.workers.dev` |
| Node + `ws` | `index.js` | loopback protocol tests only |

Shared, host-independent code: `protocol.js` (wire format, limits),
`room.js` (the room), `hub.js` (admission, hello and uid takeover, rate
limits, lanes, PING/PONG, leaving, deadlines). The hosts are thin transports:
`index.js` for Node, `worker/src/coop.js` for the Durable Object (with
`worker/src/conn.js` adapting the Workers WebSocket, which has no
`bufferedAmount` or `terminate()`).

## Production entry

- `GET /health` returns the public Google web client ID, aggregate availability
  and `worlds` including per-world capacity, player count and availability.
- `POST /account/login` verifies a signed Google ID token for a verified Gmail
  account. The browser uses same-origin POSTs under `/account/`. Pages Functions
  and the Vite middleware exchange a Secure, HttpOnly cookie for the Worker's
  bearer credential. A profile check renews the 90-day session. A new login
  replaces it. The private Dev flag is renewed separately, never exposed to peers.
  At Google sign-in the Worker checks the verified email against the original
  `DEV_ACCOUNT_EMAIL` secret and the optional comma-separated
  `ADDITIONAL_DEV_ACCOUNT_EMAILS` secret. Each entry must match the full
  address, ignoring case. Sign out and sign in again to pick up a new grant.
  Migration v2 adds a separate SQLite PlayerProfile object
  per hashed Google subject. Nickname and avatar are shared across worlds.
  Login and profile return the account's latest position per world. Join
  returns the selected world's position so a city start can ignore it and an
  explicit resume can load the correct region, height and heading. The room
  checkpoints changes from accepted player states every 15 seconds and on
  disconnect. Deleting the character clears both positions. No route history
  is retained. The last ground point stays available during flights.
  Multiplayer browser saves and bags are scoped to player ID, region and world.
- Optional sign-in also provides solo campaign and free play saves through
  `POST /account/save`. The client sends the authenticated uid, slot, previous
  revision, unique new revision and the checkpoint state (null for reset).
  Conflicting writes return 409. A failed transfer stays queued locally.
  Guest saves remain separate. Deleting the account also deletes solo saves.
- `POST /account/feedback` lets signed-in accounts list ideas and bugs and
  set or remove one vote per post. SocialHub ranks posts by votes, newest
  first on ties. Creating a post requires verified Premium and is limited
  to one new post per minute and five per rolling 24 hours per account.
  Deleting the account removes its posts and votes.
- `POST /account/join` requires the chosen world and saved character version.
  It issues a single-use ticket for `/ws?world=relaxed` or `/ws?world=realistic`
  with subprotocols `atc-v2` and the ticket. Redeem within 30 seconds.
  The realistic world is open to all signed-in players with a character.
  The relaxed world requires Premium at issue and redemption. Verified
  administrators opt in with `adminEnabled: true`. Without a membership
  binding only these administrators can join. A paid socket closes at the
  end of its verified period (4403). Rejoin to verify a renewed period.
  Either world offers Pardubice, Praha, Brno and Zlín alongside any
  saved return point. City selection does not change the room.
  The server supplies the profile and ignores client claims about identity.
  Keep credentials out of URLs and logs.

## Run locally

Node relay (port 8081):

```bash
cd server-city
npm install
npm start
npm test             # ~17 s: reconnect, spoofing and every abuse ceiling
```

The Worker (port 8787), with wrangler 4 on the machine:

```bash
cd server-city/worker
npx wrangler dev --local     # no login needed, nothing leaves the machine
cd .. && npm run test:worker # ~35 s, see "Tests"
```

The optional integration test runs two independent Chrome contexts against a
local Worker. Start Vite, then from the repository root set `VITE_ORIGIN`
to its loopback URL (127.0.0.1), `PLAYWRIGHT_MODULE` to a local
playwright-core entry point if necessary, and run
`node --test server-city/worker/test/game.mjs`. Its ephemeral signing key is
used only by the loopback test Worker. Never set test vars in production.
Two live players need two distinct Google accounts.

### Shared street and vehicle checks

Run the two-browser command above with one scenario per invocation.
Use a separate existing directory for each `MP_REPORT` to keep the paired
screenshots. The suffixes `0` and `1` identify Marek and Pavel. Setting
`MP_START_SECONDS` offsets the epoch in the two disposable pages only.

* `MP_SYNC=1 MP_START_SECONDS=30402606` delays incoming messages to Pavel
  by 120 ms. It checks a late join during a drive, doors, both directions
  of fire, spatial sound, glass damage, a fresh login, a change of driver,
  damage to a driven car, both exit orders and a disconnect.
* `MP_PVP=1 MP_START_SECONDS=30402606` uses the same 120 ms delay. It checks
  pistol and SMG fire, a miss, ammunition, armour, the driver's side window,
  a fatal shot each way, replay after revival and region and world isolation.
  Run `node --test tests/room-pvp.test.mjs` for additional cover, range,
  delayed delivery and three-hit building window checks.
* `MP_AID=1 MP_START_SECONDS=30402606` checks waiting, H at 10 m and
  10.001 m, a caller leaving and returning, the ambulance's approach and
  both medics, a pedestrian call and hospital respawn. The clock runs in
  real time with a fixed dispatch draw to leave time for the second login.
  Use `MP_AID=resume` to reload the patient in the realistic world and
  check the original ETA, on-site revival and single hospital fee after
  pressing H twice on a second fall.
  Run `node --test tests/room-aid.test.mjs` for the 30 and 70 s endpoints,
  patient reconnect, competing calls and H during treatment.
* `MP_CAR_RIDE=1 MP_START_SECONDS=30402606` watches the handover one
  frame at a time and measures engine and radio audio in both contexts.
* `MP_DEV_CAR=1 MP_START_SECONDS=30402606` clicks Spawnout in Marek's
  Dev tab. Pavel plays without Dev Mode and receives messages 120 ms late.
  Check the unoccupied car, Marek's fresh login and second spawn, then
  Pavel taking the first car, driving it and getting out.
* `MP_PUBLIC=1 MP_START_SECONDS=30402606` checks a pedestrian, a bicycle,
  panel house doors, lift destination, NPC boats and boarding at the river.
* `MP_INSIDE=1 MP_START_SECONDS=30402606` operates a real panel house from
  both clients with E, K and the arrow keys. The checks include physical
  door clearance, a knock and reply, both passengers during ascent and
  descent, disconnect in transit and restoring the house on a fresh login.
* `MP_VENUES=1 MP_START_SECONDS=30402606` checks the Lidl trolley, a
  basket, restaurant tray and chair, and both directions of the automatic
  doors at Pardubice airport. The harness prepares a local tray without
  payment and calls the game's impact handler on two public venue actors.
  Both interior scenarios delay Pavel's incoming frames by 120 ms.
* `MP_RING=1 MP_ISLAND=2 MP_DENSE=1 MP_START_SECONDS=30402945 MP_RING_SECONDS=30403030.78`
  samples a busy Pardubice roundabout before and after leaving shared
  simulation range. Omit `MP_DENSE` for standard traffic. The files
  `ring.json` and `return.json` include 20 samples per client per phase,
  duplicate trip keys and pairs of centres closer than two metres.
  The latter is a diagnostic and cannot detect every body contact.

Clients share changes through the existing event relay. A new client requests
up to 512 current records from an active peer in its region. After the last
peer leaves, no server copy of these records remains. Shot effects, speech
and door animation are transient. Test personal saves separately.

Player hits travel with the existing `shot` event. Both clients must publish
a current `pvp` pose timestamp. The shooter traces the drawn avatar, and the
target checks the sender, weapon, range, pose history and local cover before
applying damage. A directed `pvp-hit` confirms it to the shooter. The relay
stamps identities and isolates worlds. It does not simulate shots or enforce
ammunition. Older clients still play shot effects without taking damage.

### Time and season votes

Add `MP_DAY=1` to the two-browser command above to exercise Settings → Dev
with one ordinary player and one player using `?devmode`. The latter is a
client preference, not an administrative role. Sending a proposal counts as
the first vote. The server requires every other current seat to accept that
proposal ID within 30 seconds. A refusal, a new seat, a departure or a
reconnect cancels it. Each world stores its own ballot, season and clock.
The clock starts at the selected Czech minute on approval and keeps running.
Regional time differences still apply.

Run `node --test tests/day-vote.test.mjs tests/worldclock.test.mjs` from the
repository root for relay and clock checks. The Worker suite also tests
five WebSockets, hibernation, late joins, room isolation and alarm expiry.


## Reconnect (uid takeover)

A verified profile (a test `hello` on Node) with a uid that is already seated **replaces** the old socket instead of
adding a second seat:

1. the new socket takes the seat and inherits the previous `lastState`, so
   peers never see the avatar vanish and reappear,
2. the old socket is closed with `4001 replaced`,
3. the old socket's close is a **no-op**: leaving only vacates a seat the
   closing socket still owns.

Step 3 is the whole point. Without the ownership check the stale close deleted
the player who had just reconnected: everyone else still saw you, you saw an
empty city, forever. Test case F1 pins it down on both hosts.

The client itself never reconnects automatically: a dropped session stays
dropped until the player picks Multiplayer again, so no close can become a
reconnect loop.

## Limits (the server is public and unauthenticated)

Anyone who can reach `/ws` is a player, and the relay amplifies one inbound
frame into up to `MAX_PLAYERS - 1` outbound ones, so every lane has a ceiling
(`LIMITS` in `protocol.js`, enforced in `hub.js` on both hosts):

| what | value | why |
|------|-------|-----|
| frame size | 64 KiB (closes with 1009) | one huge blob x 19 peers is a free DoS |
| per-lane frame size | state/event 4 KiB, street 14 KiB, meta 1 KiB, snap 64 KiB | oversized frames are dropped before they can reach `lastState` |
| message rate | 120/s, 96 KiB/s | bursts are dropped, 3 over-budget seconds in a row close the socket |
| hello timeout | 10 s (4008) | a socket that never joins is not a player |
| back-pressure (Node) | drop over 256 KiB buffered, terminate over 1 MiB | a stalled reader must not grow the heap |
| sockets / IP | 10 (4029 in Node, HTTP 429 on the Worker) | handshake floods |
| sockets | 60 (3 per seat) | every open socket can keep sending billable frames |
| seats / IP | 6 | one machine must not be able to fill all 20 seats |
| seats | 20 | per world |
| meta | authority-only, whitelisted keys | `host` and `created` stay server-owned |
| snap | authority-only | a guest cannot dictate the shared world |
| `ev.from` | stamped by the server | a client cannot sign an event with someone else's uid |
| uid | `[A-Za-z0-9_:-]`, at most 40 chars | it ends up in a nametag texture |

The Worker adds:

| what | value | why |
|------|-------|-----|
| handshakes / IP | 30 per minute per isolate (HTTP 429) | refused in the Worker, before the Durable Object is billed |
| silence | 5 min without any frame (4003 `silent`) | dead or frozen tabs; a background tab still pings about once a minute |
| idle | 30 min seated without moving (4002) | a forgotten tab must not burn the month (an owner decision, see below) |
| socket caps | counted from `ctx.getWebSockets()` | a peer that ignores our close frame stays open (no `terminate()` on Workers) and still holds its slot |
| client IP | `CF-Connecting-IP`, set by Cloudflare | the Worker overwrites whatever the client sent |
| `/health` | cached 30 s in the Worker isolate | a menu left open does not wake the object on every poll |

Node: behind a reverse proxy every socket's `remoteAddress` is `127.0.0.1`,
so `X-Forwarded-For` is trusted by default. If the port is exposed directly,
set `TRUST_PROXY=0`.

Close codes the client tells apart (`hub.js CLOSE`, `js/netnotice.js`): `4001` replaced, `4002` idle,
`4003` silent, `4402` budget used up, `4503` budget cannot be measured; `4000` protocol error, `4008`
hello timeout, `4029` too many sockets.

Open for the owner to decide:

- The 30-minute idle close (4002) is new; the VPS never did it. A player who
  parks for half an hour, or whose tab sits in the background that long,
  drops to solo until he picks Multiplayer again. It protects against a
  forgotten foreground tab sending 10 Hz all night (about 1,800 requests an
  hour). `IDLE_MS = "0"` turns it off; a longer value softens it.
- The client never reconnects by itself. Cloudflare drops every socket on a
  deploy and on its own runtime updates, more often than a VPS restarted, so
  players will see "Server spadl" now and then. The server side is ready for
  a bounded retry (uid takeover keeps the seat); it is not built.

## Cost guard (the Worker)

The owner pays the Workers Paid subscription and nothing on top. Per month
(the cycle runs from the 13th to the 13th) the subscription includes, shared
by ALL the account's Workers:

- 1,000,000 Durable Object requests: every fetch and alarm is one, an inbound
  WebSocket message is 1/20 (outbound messages are free);
- 400,000 GB-s of Durable Object duration: 128 MB per object, billed while
  the object is awake.

Over that: 0.15 USD per million requests and 12.50 USD per million GB-s,
each rounded UP to a whole million. Measured from the account analytics on
16 Nov 2026, Chat Motor alone uses about 80 % of the duration and about all of
the requests this cycle.

What co-op costs, as this server counts it (deliberately high): one player at
10 Hz is 36,000 messages = 1,800 requests an hour; the object is awake the
whole time anyone is connected, 3,600 s x 0.125 GB = 450 GB-s an hour,
however many players there are. An empty room costs nothing: no timers, no
alarms, and the hibernated sockets of a quiet room are not billed. A menu
poll of an empty room is charged 0.1 s, not the gap since the last event
(nothing keeps an object without sockets awake after its handler).

### The own budget (always on)

`worker/src/budget.js`. The Durable Object counts its own use per billing
cycle and keeps the count in its SQLite storage, written at most about once a
minute. It counts HIGH on purpose: every event is charged the time since the
previous one (up to 10 s, the hibernation delay) and the first event after a
wake a full 10 s; every inbound message counts, dropped and refused ones
included, and so does every close, fetch and alarm. A wake from hibernation
loses what was not written yet, so every write already includes a reservation
for the next minute at the current rate, and an early write happens when the
unwritten part outgrows it: after a wake the count can only come out high.

Caps per world in `worker/wrangler.toml` are `BUDGET_GBS = 25000` and
`BUDGET_REQUESTS = 150000`. The two allowances together preserve the previous
room ceilings. Position corrections add up to five messages per second for
a nearby group. Profile operations are separate from room counters.
The cycle starts on
`CYCLE_DAY = 13` (00:00 UTC). When a cap is reached every socket is closed
with **4402 `limit`** (after an ERROR frame with `code: 'limit'`), new sockets
are refused the same way, and `/health` answers `ready: false, reason:
'limit'` until the next cycle. The Worker isolate remembers the limit for up
to 5 minutes and refuses sockets itself meanwhile, so a reconnecting crowd
does not keep waking the object. The menu then reads "Server má tento měsíc
vyčerpaný limit (znovu od 13. 12.)" and a running game says so in a toast.

### The account-wide guard (optional)

`worker/src/account.js`. With the secret `CF_ANALYTICS_TOKEN` set, the object
asks the GraphQL Analytics API for the WHOLE account's cycle-to-date usage:
duration `durableObjectsPeriodicGroups.sum.activeTime` (microseconds x 0.125
GB) and requests from `durableObjectsInvocationsAdaptiveGroups.sum.requests`
and `durableObjectsPeriodicGroups.sum.inboundWebsocketMsgCount`. It asks once
when a cycle's first player joins (from an alarm a moment later) and then at
most hourly while players are connected. Each request times out after 10 s.
Over `ACCOUNT_GBS_LIMIT = 380000` or `ACCOUNT_REQUESTS_LIMIT = 950000` (95 %
of the included amounts) co-op closes exactly like the own cap, with `scope:
'account'`. Without the secret this code never runs.

How requests are counted. Per Cloudflare's metrics docs, an inbound message
on a HIBERNATED socket shows up in the invocations dataset one for one, while
billing counts it as 1/20 (the 20:1 ratio is not applied to analytics). No
documented dimension tells such a message from a fetch, so the guard takes
co-op's OWN messages (counted by its meter) out of the invocations and adds
them back at 1/20. Other Workers' hibernated messages (Chat Motor, if it
hibernates) stay counted one for one: the guard errs toward closing co-op
early, never toward overage. **Before setting the secret, run the query once
by hand with the token and compare it with the dashboard's billable usage.**
If Chat Motor's raw invocations are already near a million, the guard will
keep co-op closed for the rest of the cycle; that is the safe default.

It fails CLOSED: a failed check (HTTP error, GraphQL error such as a wrong
field name, a timeout) is retried after `ACCOUNT_RETRY_MS = 120000`, and
after `ACCOUNT_FAILS_TO_CLOSE = 2` failures in a row co-op closes with
**4503 `unmeasured`** and `/health` answers `reason: 'unmeasured'`. While it
is closed a menu poll of `/health` retries the check (at most every 2
minutes); the first success reopens co-op. An earlier "over" stays over.

What is promised, and what is not. Chat Motor already uses about all of the
included requests and about 80 % of the duration this cycle, so every
request and GB-s co-op adds can be overage. Without the secret the own caps
only limit how much: up to one rounded-up million requests (0.15 USD) and,
if the account's duration crosses a million-GB-s boundary, one million GB-s
(12.50 USD; real duration under hibernation is far below what the meter
counts, so this is unlikely but possible). "Nothing beyond the
subscription" therefore holds only with the account guard set and working,
or once Chat Motor's own use comes down. Between two hourly checks co-op can
add at most about 36,000 requests and 450 GB-s.

What no cap can stop: a Workers socket has no `terminate()`. A client that
ignores our close frame keeps the socket open, and every frame it sends is
billed (1/20 request) and wakes the object (duration), after a cap has
tripped too; the DO spending limit does not block messages on open sockets
either. The caps make that bounded: one address holds at most
`MAX_SOCKETS_PER_IP` sockets, closing ones included, and the object at most
`MAX_SOCKETS`; the object's own throughput (about 1,000 events a second)
is the ceiling. Not checked: whether Cloudflare's edge drops a peer that
never acknowledges a close. Test that before deploying (`worker/test/cost.js`
has the raw client); if it does not, a determined attacker can still run the
bill up, and only taking the Worker down stops it.

### Not counted, and why that is fine

The Worker's own requests (10 million included, the menu poll and the
handshakes, refused ones too: on `*.workers.dev` there is no WAF rule in
front of the Worker, so a curl loop from many machines is only limited by
the 10 million; serve the Worker on a custom domain in the owner's zone and
add a free rate-limiting rule for `/health` and `/ws` for real protection),
Workers CPU, the few SQLite rows (budget once a minute, the
snapshot and meta when they change; the per-socket data lives in the free
WebSocket attachments), outbound WebSocket messages (free). Workers Logs are
switched off in `wrangler.toml`: with hibernation every inbound message is an
invocation, and logs bill per event.

## Deploy (the integrator, with the owner's yes)

Release the feedback route on the account Worker with the matching web
proxy and client. Free voting and the verified owner's Premium switch work
independently of billing. Before enabling posts for paying subscribers,
connect `PREMIUM_ACCOUNTS` on this Worker to the same subscription ledger
used by the game and check both active and expired memberships. The current
[billing integration](../js/premium/billing/README.md) only verifies test
subscriptions. The local Vite ledger does not supply a Worker binding.

`worker/` has no package.json, so a bare `npx wrangler` would fetch the
newest wrangler from npm. Use the pinned version that was tested (4.163.0,
already in the npx cache on the owner's machine):

```bash
cd server-city/worker
npx wrangler@4.163.0 whoami              # the account b7117cdad0da911d200d1cff741dd934
npx wrangler@4.163.0 deploy              # deploys CoopRoom (v1) and PlayerProfile (v2)
curl https://among-the-city-coop.digifycz.workers.dev/health    # {"ready":true,...}
```

Optional account guard: create an API token (dash: My Profile, API Tokens,
Create Custom Token) with the single permission **Account, Account Analytics,
Read** for this account, then

```bash
npx wrangler@4.163.0 secret put CF_ANALYTICS_TOKEN    # paste the token
curl https://among-the-city-coop.digifycz.workers.dev/health    # "account": {...} appears
```

Then set the client: in `server-config.js`,
`export const SERVER_URL = 'https://among-the-city-coop.digifycz.workers.dev';`
and deploy the site (amongthecity.pages.dev) as usual. To change a cap, edit
`[vars]` and run `npx wrangler@4.163.0 deploy` again.

## Tests

- `npm test`: the Node relay, 22 cases over a real socket on a free port.
- `npm run test:worker`: spawns `wrangler dev --local` (six instances in
  parallel, plus one restarted on the same storage) with test vars and runs
  the same scenarios against the Durable Object, plus waking from
  hibernation, both budget guards (the account one against a stub GraphQL
  server, failing closed and surviving a hung request), the per-IP caps
  behind Cloudflare's address, peers that never answer a close, the
  handshake limiter, reaping by alarm, the `/health` cache and the menu-poll
  charge, a snapshot written before a wake, and a restart; the cycle
  arithmetic, the meter and the request formula are tested directly. Wrangler is found in
  `server-city/node_modules/.bin` or through `WRANGLER=/path/to/wrangler`.
  `TEST_ROOMS=1` (test only) lets `?room=` pick a room per test and enables
  `POST /__test/forget`, which drops the object's memory the way hibernation
  does.

## Environment knobs

| var | default | host | meaning |
|-----|---------|------|---------|
| `PORT` | `8081` | Node | listen port |
| `HOST` | `127.0.0.1` | Node | bind address |
| `TRUST_PROXY` | `1` | Node | read the client IP from `X-Forwarded-For` |
| `MAIN_ROOM_CODE` | `PARDUBICE` | both | internal relay label, separate objects per world |
| `MAX_PLAYERS` | `20` | both | seat cap |
| `MAX_SOCKETS` | `3 x MAX_PLAYERS` | both | open sockets, joined or not |
| `MAX_SOCKETS_PER_IP` | `10` | both | open sockets from one address |
| `MAX_PLAYERS_PER_IP` | `6` | both | seats one address may hold |
| `HELLO_TIMEOUT_MS` | `10000` | both | grace period to say `hello` |
| `SILENCE_MS` | `300000` | Worker | no frame at all for this long closes the socket |
| `IDLE_MS` | `1800000` | Worker | seated and not moving for this long closes it (0 = off) |
| `BUDGET_GBS`, `BUDGET_REQUESTS` | `25000`, `150000` | Worker | configured caps per world per cycle |
| `CYCLE_DAY` | `13` | Worker | billing cycle start day (00:00 UTC) |
| `CF_ANALYTICS_TOKEN` | (secret, unset) | Worker | turns on the account guard |
| `CF_ACCOUNT_ID` | the account | Worker | account the guard asks about |
| `ACCOUNT_GBS_LIMIT`, `ACCOUNT_REQUESTS_LIMIT` | `380000`, `950000` | Worker | account-wide limits |
| `ACCOUNT_CHECK_MS` | `3600000` | Worker | how often the guard asks while players are on |
| `ACCOUNT_RETRY_MS` | `120000` | Worker | retry after a failed check |
| `ACCOUNT_FAILS_TO_CLOSE` | `2` | Worker | failed checks in a row that close co-op (4503) |
| `ACCOUNT_TIMEOUT_MS` | `10000` | Worker | timeout of one analytics request |
| `DEAD_GRACE_MS` | `10000` | both | a closed socket stays on the hub's books this long |
| `HEALTH_TTL_MS` | `30000` | Worker | `/health` cache in the Worker isolate |
| `UPGRADES_PER_MIN` | `30` | Worker | handshakes per address per minute |
