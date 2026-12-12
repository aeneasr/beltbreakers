# Host Beltbreakers

Beltbreakers runs the simulation in the host's browser. The Node process serves static files and connects browsers for WebRTC. No account or API key is required.

## Local game

Use Node.js 22.18 or newer and a browser with WebGL 2 and hardware acceleration. Only one computer needs to run the server.

If you have **BELTBREAKERS.zip**, extract it and run `node server/start.mjs` from the BELTBREAKERS folder. The ZIP includes the server dependencies.

If you have the source files, run these commands from the project root.

```sh
npm ci
npm run build
npm start
```

By default, the server listens on all interfaces on port 4173. Set `HOST` and `PORT` to change this. For a test on one machine, use `HOST=127.0.0.1 npm start`. For development, `npm run dev` and `npm run preview` use the same signalling service.

The production server compresses JavaScript, CSS and ship models when the browser accepts gzip. It caches the compressed files in memory. Browsers can reuse files after a cache check.

1. Open the game in a browser. For local network play, use the same **LAN game** address from the startup output on all computers, including the host. A link to `localhost` only works on that machine.
2. Select your ship. Each ship belongs to one of the two teams. Select **Multiplayer** and **Host match**.
3. If **First flight** appears, select **Skip tutorial** to create the room immediately. To practice first, select **Start tutorial**. When you finish, select **Host match** to create the room.
4. On the **Preflight** screen, select **Copy invite** or share the six-character room code. The ships stay in formation. The match timer stays at **30:00** until launch.
5. Guests open the invite link or enter the code under **Multiplayer** on the same server. They select **Join**. If **First flight** appears, they can select **Skip tutorial** to connect immediately or **Start tutorial** to practice. After practice, select **Join room**. The tutorial keeps the selected ship and room code but does not reserve a seat.
6. Check both team lists in **Preflight**. If one team is full, a guest can select a ship on the other team. As host, select **Start match** when you want to launch. You can start without guests. Keep the host tab active. Players can also join during flight. Press **Esc** to copy another invitation during play. The flight menu keeps the match running.

A team has 20 seats. A human takes over an AI seat on the selected team. If a guest leaves, AI takes over that seat. The handover keeps the current position and relaunch timer. A returning player must still fly back from the No Man Zone after a loss. The new pilot starts with zero personal earnings and a fresh bounty. The team keeps all the cash it earned.

As a guest, press **Esc** and select **Leave match** to release your seat. A crash or network loss can delay the handover while the host checks the connection.

During flight, press **Esc** and select **Hangar** to spend your cash. The match continues and your ship is vulnerable. You can equip a ship on your team and buy upgrades. The flight menu shows **Active** and **Queued** equipment. Changes take effect only when you relaunch after a loss or start the next round. Spending cash does not reduce your team total.

After a round, select **Hangar** to change ships on the same team or buy upgrades. Guests can select **Ready** or **Undo ready**. Opening the hangar clears a guest's ready status. The host sees the number of connected guests and how many are ready. **Rematch** starts the next round immediately, even if some guests are still choosing ships. The host applies the last valid selection received before the new round.

You can change your selection during the relaunch countdown. If the host gets the change too late, the current ship keeps its equipment. A guest who missed the start of a new round sends the pending selection again on the first flight update. The change can then take effect at the next relaunch.

If the host leaves, all guests disconnect. The game has no host migration. When the host selects **End match**, the game sends the latest cash totals before closing the room. A sudden network failure can interrupt this last update.

All players must use the same protocol. Protocol 6 adds equipment changes during flight and the current locations of blue ore. If a guest sees **Version mismatch**, both players should refresh the game from the same server and start a new room.

## Team cash

The first team to earn **$100 million** wins. A single cut can pay both teams. If both reach the goal on the same cut, the larger total wins. At 30 minutes the larger total wins even if neither team reached the goal. Equal final totals give a draw.

- A standard asteroid pays $100,000. A big asteroid pays $200,000 and splits into two or three chips. Each chip pays $60,000.
- Blue ore triples the payment, including for chips from a blue asteroid. The hot zone doubles the payment if the rock is inside when it breaks. Both bonuses apply to the final hit. Each other pilot who helped cut the rock earns $25,000, even on the opposite team.
- When a depleted blue asteroid returns, its ore moves to another eligible asteroid in the same cluster. If none is available, the ore waits. Each receipt uses the ore value at the time of the cut.
- Destroying a rival ship pays its bounty. The bounty starts at $10,000 and rises by $10,000 for each rock the rival breaks in that life, up to $50,000. The rival keeps all previous earnings. Collisions pay nothing.
- Mining, assists and bounties count for the team, including cash earned by AI pilots. A player who earned cash and stayed until their team won gets $1 million more. This personal bonus does not increase the team total.

## Internet play

Expose one origin for the game and its `/signal` WebSocket path. Use HTTPS with a reverse proxy that preserves the HTTP Host header and forwards WebSocket upgrades. Route members of a room to the same process. Room codes and temporary reconnect tokens exist only in process memory.

The default ICE configuration uses local candidates for loopback and private IPv4 addresses. On a public hostname the browser also contacts Google's public STUN service. Some network pairs cannot establish a direct route. A TURN server can relay their WebRTC traffic. To specify your own servers, set `VITE_ICE_SERVERS` before building. Use JSON with standard `RTCIceServer` entries. For example, to disable external discovery, run the following command.

```sh
VITE_ICE_SERVERS='[]' npm run build
```

An example of the JSON format follows.

```json
[
  { "urls": "stun:stun.example.org:3478" },
  { "urls": "turns:turn.example.org:5349", "username": "temporary-user", "credential": "temporary-password" }
]
```

Vite embeds this configuration in the public client. Do not put long-lived secrets in the bundle. This project does not issue TURN credentials. The command `npm run package:game` rebuilds both `dist` and the ZIP with the default network settings. If you need custom servers, use `npm run build` with `VITE_ICE_SERVERS` before you deploy `dist`.

Use access controls appropriate for the deployment. Room codes are invitations. There is no account authentication, trusted inventory service or competitive anti-cheat. Each browser stores its own career for the current site address. To change addresses, first select your callsign and **Export career**. Use **Import career** at the new address. The host validates ship indices, team assignment, upgrade limits, inputs and game results. Play with hosts you trust.

## Network behavior

- The signalling service introduces the host and guests. It does not carry match state. Once connected, each guest has a direct WebRTC connection to the host, or a relayed WebRTC connection if TURN is configured and needed.
- The host runs fixed simulation steps and sends up to 15 world updates per second. For 40 ships, a typical update is about 2,300 to 2,500 bytes. With 39 guests, allow about 12 Mbit/s of upload for these updates alone, plus events and transport overhead. The host needs enough CPU and upstream capacity for all peers.
- Each update carries the current ships, upgrades, cash totals, blue ore, damaged rocks, return timers and active chips. Guests calculate chip motion from the parent asteroid's timer. A guest who joins late or misses a previous update can still see the current field and equipment. Protocol 6 adds 58 bytes per update, or about 0.27 Mbit/s for 39 guests at 15 updates per second.
- Guests send flight commands. They predict their own movement and aim, smooth remote movement, and correct their position from host updates. A reliable channel carries the layout, roster changes, effects, cash receipts, results and rematches. The guest waits for the matching state before showing a fracture. The host clears stale controls.
- A brief signalling outage triggers reconnect attempts with the same code. Existing peers can keep playing even if signalling stays offline. The flight menu shows **Invites unavailable** while the host cannot accept new connections. Start another room if the invitation service does not recover.
- The host clears a guest's flight commands at the next update check after 500 ms without fresh input. This does not release the seat. A closed or failed peer connection can release it immediately. If WebRTC reports a disconnected link, the host allows 10 seconds for recovery. A state change cancels that timer. The [WebRTC standard](https://www.w3.org/TR/webrtc/#dom-rtcicetransportstate-disconnected) lets the browser decide when to report the loss. There is no fixed time from a crash to AI takeover.

## Check a room

Use `npm test` to check packet handling and a full simulated match. Use `npm run test:webrtc` to check the production server and 39 guest connections. The latter needs Playwright Chromium and permission to bind a local socket. It checks the preflight roster, manual launch, full teams, AI handover, reconnects, ready status, rematches and a signalling outage. It also checks equipment changes during flight, cancellation and late delivery.

For a full round at normal speed with two browser contexts and 38 AI pilots, run the following command.

```sh
SUNDER_RTC_SOAK=1 node --import tsx --test tests/net-browser.test.ts
```

The test sends flight controls through the game session. It records team cash and pilot statistics every 15 seconds in `test-results/webrtc-*.json`. At the end it compares both peers' cash totals, payouts and events, checks the flight back to mining range and buys ships and upgrades for the rematch. The report includes clock differences and WebRTC data channel payload sizes. These local tests do not measure internet latency, protocol overhead or rendering performance.

To run a full round with all 40 seats sending controls, use this command.

```sh
SUNDER_RTC_FULL=1 VITE_ICE_SERVERS='[]' node --import tsx --test tests/net-browser.test.ts
```

One host and three groups of 13 guest sessions run in four isolated Chromium contexts. The script waits for all 40 pilots in preflight, then uses the host's start command. Each pilot starts in a free ship with a separate empty wallet. Five pilots per team aim to equip each ship type. Each pilot spends match earnings on the selected ship and one upgrade as soon as the pilot can afford both.

The test checks all 39 WebRTC links, mining and kill events in order, ore changes, equipment at relaunch, all 40 wallets and both team totals. After the round, all guests signal that they are ready. The host starts a rematch and checks that every pilot gets the selected ship and upgrades, including pending orders. The script writes the report to `test-results/webrtc-full-room-*.json`. The pilots use precise scripted aim. The test measures local network load. A match with human pilots can take a different amount of time.

### Check delayed connections

```sh
SUNDER_RTC_LATENCY=1 VITE_ICE_SERVERS='[]' node --import tsx --test tests/net-browser.test.ts
```

This test uses two Chromium sessions and 38 AI pilots. It starts with 24 seconds left. The two test pilots cut the same blue asteroid from opposite sides, fight, then test relaunch, boost and turns. The test uses the game's keyboard controls. It writes one report per case to `.local/webrtc-conditions-*/`.

The test adds delay in each direction after the browser receives each WebRTC message. Loss applies only to unordered commands and flight updates. It compares guest movement with the same input before and after the network correction. The host measures the time from relaunch to cutter range.

The test excludes rendering, internet congestion and relay routes. The guest can predict motion for up to 300 ms without a fresh update. After that, motion can stop until the next update. The host clears controls older than 500 ms. The host decides when a hit lands, so delay can change who wins a close contest.

### Guest handover and link loss

The [Candidate 14B report](../evidence/tests/handover-14b.json) covers a three-seat trial with 150 ms of added delay each way. After one guest left through the normal exit sequence, AI took over. The next guest joined with 1.401 seconds left on the relaunch timer. The new pilot received no cash or upgrade from the previous occupant. Each pilot earned $300,000 and bought the same engine upgrade. The second order took effect on relaunch after the next loss. The two boosted flights back to cutter range took 5.65 and 5.80 seconds.

All three clients saw the cutter delay an asteroid's return by one second. They agreed on the final ore locations and payments. In a separate Chromium run, the test closed a bare guest tab without the game's exit handler. The host cleared the commands after 0.559 seconds. The browser reported the loss after 5.954 seconds. AI took over after 15.965 seconds. These times describe one local test.

The [earlier 40-seat test](../evidence/tests/room-13.json) used Candidate 13. The SHA-256 checks in the 14B report matched 24 of the 26 files, including all network modules and test drivers. Only `src/sim/aim.ts` and `src/sim/index.ts` changed in that set. A [separate replay](../evidence/tests/reform-parity.md) compared both simulations. All 804 asteroid return decisions and 29,552 events matched. A delayed preview can still differ briefly from the host's decision.

### Current cash race and equipment test

The [Candidate 15C report](../evidence/tests/room-15c.json) covers a normal-speed match on 12 December 2026. One host and 39 guests used native WebRTC. All 40 scripted pilots mined and fired. No one disconnected. Each session recorded 14,208 events. All pilots agreed on 1,044 mining payments and 255 ship losses. All 39 guests signalled **Ready** and joined the rematch.

| Team | Cuts | Mining | Assists | Bounties | Team cash |
|---|---:|---:|---:|---:|---:|
| Helion | 556 | $80,680,000 | $15,725,000 | $4,080,000 | $100,485,000 |
| Umbra | 488 | $72,280,000 | $12,975,000 | $4,200,000 | $89,455,000 |

All wallets started empty. Pilots spent $68,000,000 on 30 ships and 40 upgrades. The host applied all 40 orders at relaunch. Five pilots flew each of the eight ship types. Each wallet balance plus spending matched the pilot's earnings. All 253 relaunches put the pilot beyond cutter range. The median return flight took 9.43 seconds at normal thrust or 5.78 seconds with boost, after the two-second countdown.

The game clock measured 241.483 seconds. The host clock measured 241.489 seconds. The 95th percentile of the clock difference was 31.37 ms. The host sent 12.207 Mbit/s of game data. Each guest received about 313 kbit/s on average.

The test used GPU-disabled Chromium on one M4 Max. Two separate 1280 × 720 game captures overlapped the test. The shared workload can affect timings. This run did not measure rendered frame rate or internet performance.

### Earlier cash race and delay tests on Candidate 13

The [Candidate 13 report](../evidence/tests/room-13.json) covers the 12 December 2026 test of protocol 6. All 40 pilots started with a free ship and an empty wallet. The scripts could aim precisely and buy equipment while flying.

| Team | Cuts | Mining | Assists | Bounties | Team cash |
|---|---:|---:|---:|---:|---:|
| Helion | 580 | $78,440,000 | $15,775,000 | $4,500,000 | $98,715,000 |
| Umbra | 584 | $79,040,000 | $16,575,000 | $4,490,000 | $100,105,000 |

Each session recorded 15,399 events. All agreed on 1,164 mining payments, including 105 cuts where the ore changed before the round ended. Pilots spent $64,900,000 on 29 ships and 39 upgrades. The host applied 37 orders after a loss and two at the rematch. For each pilot, the remaining balance plus spending matched total earnings.

All 261 relaunches placed the ship beyond cutter range. The median flight back took 9.38 seconds with normal thrust or 5.50 seconds with boost, after the two-second countdown.

The match took 253.233 seconds in the game and 253.250 seconds on the host. The 95th percentile of the clock difference was 31.53 ms. The host sent 12.209 Mbit/s of game data. Each guest received about 313 kbit/s on average. No one disconnected. All 39 guests signalled **Ready** and joined the rematch.

In the four separate delay tests, both peers agreed on mining payments, bounties and final wallets. The 95th percentile of the position correction was 0.074, 0.111, 0.201 and 0.326 m at 0, 25, 60 and 110 ms of added delay each way. At 110 ms and 10% loss, one correction reached 1.002 m. The guest ship did not stall in any of the 3,750 frames. All tests ran on one computer with graphics disabled. Internet performance can differ.

### Earlier cash race test with the 12C field checks

The [Candidate 12C report](../evidence/tests/room-12c.json) covers the 12 December 2026 tests with the new guest checks for invalid asteroid data. The tests used native WebRTC on one computer with the GPU disabled. The host started the match after 39 guests joined. All 40 pilots mined and fired. Each session recorded 14,105 events. All pilots received the same results. No one disconnected. All 39 guests signalled **Ready** and joined the rematch.

| Team | Asteroids | Mining | Assists | Bounties | Team cash |
|---|---:|---:|---:|---:|---:|
| Helion | 519 | $84,260,000 | $11,600,000 | $4,200,000 | $100,060,000 |
| Umbra | 425 | $66,840,000 | $11,025,000 | $4,400,000 | $82,265,000 |

The 944 asteroid breaks included 313 chips, 134 blue rocks and 200 hot zone cuts. These counts can overlap. Each pilot on the winning team received an extra $1 million outside the team total.

All 289 relaunches put the pilot outside cutter range. The median distance back to range was 815 m. The median trip took 9.78 seconds with normal thrust or 5.78 seconds with boost. These times exclude the two seconds before relaunch.

The round took 258.083 game seconds and 258.085 seconds on the host clock. The host sent 11.777 Mbit/s of game data on average. Across 10,023 samples, the 95th percentile of the clock difference was 31.67 ms.

Both peers agreed on the mining payments, bounties and final wallets in all four delay tests. The guest ship did not stall in any of the 3,749 sampled frames. The table compares the 95th percentile of the guest position correction in the two builds. Each test used a different field.

| Added delay each way | Loss | Candidate 12C | Candidate 12A |
|---|---:|---:|---:|
| None | 0% | 0.081 m | 0.076 m |
| 25 ± 5 ms | 1% | 0.094 m | 0.096 m |
| 60 ± 15 ms | 3% | 0.181 m | 0.206 m |
| 110 ± 35 ms | 10% | 0.319 m | 0.349 m |

At the highest delay, the largest correction was 0.747 m in 12C and 0.644 m in 12A. The field and computer load varied, so these changes do not measure the effect of the guest checks alone.

A separate check displayed the standings in three independent browser sessions. A guest earned $400,000, reloaded the page and rejoined. The guest then earned $120,000 and repeated the test. The host and the other guest saw AI take over each time. The returning pilot started with zero match earnings on each visit. The saved wallet held $520,000 after both payments. Each reload occurred after the browser finished saving.

### Earlier cash race test

The [Candidate 12A report](../evidence/tests/room-12.json) covers a normal-speed round and four separate delay tests on 12 December 2026. All tests used native WebRTC on one computer with graphics disabled. The clients used protocol 5 without an external discovery or relay service.

The host opened a room with 39 AI pilots. Three groups of 13 guests joined before the host launched the match. All 40 pilots mined asteroids and fired pulses. The game clock measured 300.967 seconds. The host clock measured 300.980 seconds. Each session recorded 16,566 events. The counts for each type matched. All sessions recorded the same 1,103 asteroid breaks and 337 ship losses in order.

| Team | Asteroids | Chips | Blue | Hot | Assists | Kills | Team cash |
|---|---:|---:|---:|---:|---:|---:|---:|
| Helion | 556 | 179 | 45 | 91 | 570 | 165 | $100,060,000 |
| Umbra | 547 | 166 | 49 | 53 | 626 | 172 | $94,520,000 |

The asteroid count includes chips. A chip can be blue and inside the hot zone. Each category counts that chip once. Only the first three payment columns below contribute to team cash. The final column includes the personal win bonuses.

| Team | Mining | Assists | Bounties | Win bonuses | Total paid |
|---|---:|---:|---:|---:|---:|
| Helion | $80,720,000 | $14,250,000 | $5,090,000 | $20,000,000 | $120,060,000 |
| Umbra | $73,820,000 | $15,650,000 | $5,050,000 | $0 | $94,520,000 |

All 334 relaunches put the ship outside cutter range. The median distance back to range was 814.5 m. Pilots completed 326 return flights. The median return flight took 9.63 seconds with normal thrust and 5.73 seconds with boost. These times exclude the two seconds before relaunch.

No one disconnected. All 39 guests signalled **Ready** and joined the rematch with their original ships. All sessions received the new field and fresh cash totals. The test stopped after the opening frames of the rematch.

The median difference between host and guest clocks was 11.61 ms. The 95th percentile was 30.67 ms across 11,700 samples. The host sent 11.805 Mbit/s and received 0.106 Mbit/s on average. These rates include only game data. Allow extra capacity for network overhead.

Each delay test used a separate room with two peers. The table shows the 95th percentile of each per-frame correction. The pilot who broke the blue asteroid earned $300,000. The other pilot earned a $25,000 assist. The host then destroyed the guest ship and collected its bounty.

| Added delay each way | Loss | Position | Angle | Return flight | Bounty |
|---|---:|---:|---:|---:|---:|
| None | 0% | 0.076 m | 0.143° | 5.15 s | $20,000 |
| 25 ± 5 ms | 1% | 0.096 m | 0.147° | 5.33 s | $10,000 |
| 60 ± 15 ms | 3% | 0.206 m | 0.157° | 5.42 s | $20,000 |
| 110 ± 35 ms | 10% | 0.349 m | 0.144° | 5.52 s | $10,000 |

Both peers agreed on cash, mining events and bounties in all four tests. The guest ship moved on the first frame of boost after relaunch. The largest position correction was 0.644 m. The guest ship did not stall in any of the 3,749 frames.

After the 12A test build, we added two checks to protect guests. They reject updates that exceed the field limits or show an intact asteroid and its chips together. Valid updates use the same format.

### Historical results before the cash race

The [Candidate 10 report](../evidence/tests/room-10.json) covers the earlier protocol 4 tests on 12 December 2026. All 40 pilots mined and fired. Each session recorded 15,445 events and the same 822 asteroid breaks in the same order. All 39 guests signalled **Ready** and joined the next flight. No one disconnected.

That test ran for 285.700 game seconds and 285.715 seconds on the host's clock. In 11,076 samples, the median clock difference was 14.40 ms and the 95th percentile was 32.37 ms. The host sent 11.75 Mbit/s and received 0.110 Mbit/s on average. These rates include only game data. With 110 ± 35 ms of delay in each direction and 10% loss, the 95th percentile of guest position correction was 0.338 m.

Earlier reports include the [Candidate 9 room](../evidence/tests/room-9.json), [two-player round](../evidence/tests/peer-final.json), [delay tests](../evidence/tests/peer-delay-final.json) and [guest flight comparison](../evidence/tests/peer-timing.json). These tests used older rules and layouts.
