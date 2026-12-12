[![Kestrel over Nysa in the WebGL game](evidence/world/candidate15c-hero.png)](https://aeneasr.github.io/beltbreakers/)

# BELTBREAKERS

The first team to earn **$100 million** wins. Break a large asteroid and race the other pilots to its pieces. Follow the moving hot zone for double pay, look for rare blue ore or collect a bounty on a rival miner. Each team has 20 seats. AI pilots take the empty seats in solo and peer matches.

[Play Beltbreakers on GitHub Pages](https://aeneasr.github.io/beltbreakers/) · [Host a multiplayer game](server/README.md)

The web version includes the tutorial and solo matches. Run `npm run build:pages` to build it in `dist/`. Publish the contents of that folder to the `gh-pages` branch with a .nojekyll file.

## Play

If you have the **BELTBREAKERS.zip** release, extract it and run `node server/start.mjs` from the BELTBREAKERS folder. See the [quick start](scripts/PLAY.txt) for network play.

Use Node.js 22.18 or later and a browser with WebGL 2 and hardware acceleration. The game includes the finished ships, cockpits, maps, fonts and sounds. You can play without installing Blender.

```sh
npm ci
npm run build
HOST=127.0.0.1 npm start
```

Open [the game on this computer](http://127.0.0.1:4173/). Select **Single Player** to fly with 39 AI pilots. Use the ship selector to change teams. In the **Hangar**, drag to inspect a hull or press **V** to see its cockpit. You can preview a ship before you buy it.

For development, use `npm run dev` and open the address that Vite prints. Use `npm run package:game` to build a shareable copy in `release/BELTBREAKERS.zip`. It includes the game server and uses the default network configuration. Use the same browser profile and address each time to keep your career.

### First flight

The first time you start or join a match, choose **Start tutorial** or **Skip tutorial**. Practice in your selected ship. The lesson keeps your room code. It does not reserve a seat in a running match.

1. **Break the large asteroid.** Hold the cutter on it until it breaks. The last hit earns $200K.
2. **Mine a piece.** Aim at either piece and cut again for $60K.
3. **Collect a bounty.** Aim at the red diamond and fire pulses. Follow the ship as it moves after the first hit. The practice rival has mined three rocks and pays $40K.
4. **Try the return flight.** Fly from the No Man Zone back to the belt. Boost to get there faster.
5. **Find the blue rock.** Get within 320 m of the marked rock. The hot zone doubles the $300K for rare blue ore to $600K.

The $900K in practice stays in the lesson. Practice has no time limit. Press **T** to recenter, **K** to skip or **Esc** to pause. If you lose the rival, **T** stops the ship and keeps the damage you did. Once you finish or skip, the game remembers your choice. To practice again, press **H** on the title screen and select **Start tutorial**. When you finish, select **Start solo** or return to the guide.

### Play with friends

To play on a local network, run `npm start` after the build. Open the host computer's network address on port 4173. Use an address all pilots can reach. A link to `localhost` only works on that computer.

1. Select **Multiplayer** and **Host match**.
2. Select **Copy invite** or share the six-character room code. The room lists the pilots on each team.
3. Other pilots can open the link, or enter the code under **Multiplayer** on the same server. Select **Join**. If one side is full, select a ship on the other team.
4. The host selects **Start match**. There is no minimum guest count. AI pilots take empty seats. Other pilots can still join the match. Press **Esc** during flight to see the code again. The match continues while the menu is open.

The host browser runs the match. Each guest connects to it through WebRTC. The Node service serves the game and introduces the peers. A guest who leaves gives the seat back to an AI pilot. If the host leaves, the match ends. Keep the host tab active.

Hold **Tab** to see the pilots. **You** marks your ship. **Peer** marks another connected player. **AI** marks a computer pilot. A dot inside a visible ship marker identifies a peer. If a callsign is in use, the next pilot with that name gets a number for this match. The saved callsign stays the same.

Use trusted rooms. The game has no account system or independent inventory checks. Internet play needs a reachable server. Some networks also need a TURN relay. See [hosting, bandwidth and network setup](server/README.md).

## Win a round

Earn **$100M** as a team or lead after **30 minutes**. All payments during flight count toward the goal. The game pays all pilots who worked on a rock when it breaks. If both teams reach $100M on that break, the larger total wins. Equal totals at the finish give a draw.

| Location | What to do |
|---|---|
| Combat zone | Search nine asteroid clusters. The layout changes each round. Look for large rocks and rare blue deposits. |
| Hot zone | Follow the moving gold marker. The last hit pays twice as much if the center of the rock is inside when it breaks. You can fire from outside. |
| No Man Zone | After a loss, relaunch here and fly back. The closest rock is out of range. Boost shortens the trip and uses energy. |

Hold the cutter on a rock within 320 m to mine it. A large rock splits into two or three solid pieces. Turn to follow one before a rival takes it. Each piece can pay a different pilot. You can mine from any zone, even on the way back after a loss.

An unclaimed piece lasts about 16 seconds. Watch the marker during the last four seconds. The piece sheds grit, then breaks up without a payment. If your cutter is already on it, keep firing to finish the cut.

Watch for loose stone gathering in the gap. A rock is about to return. You can keep cutting a target behind it. The new rock waits while the cutter crosses its path. Check the name and price above the sight to see which target will pay.

| Last hit | Regular | Regular in hot zone | Rare blue | Rare blue in hot zone |
|---|---:|---:|---:|---:|
| Piece | $60K | $120K | $180K | $360K |
| Standard rock | $100K | $200K | $300K | $600K |
| Large rock | $200K | $400K | $600K | $1.2M |

Blue ore pays **3×**. In the hot zone it pays **6×**. Pieces keep the rare ore of their parent. After the pieces clear and the asteroid returns, look for a blue deposit on a different rock in that cluster. A rock that someone is already cutting keeps its ore. Each pilot who cut the same rock before someone else finished it earns a flat **$25K assist**.

The hot zone stays at a cluster for 25 seconds, then travels for 10 seconds. The extra cash for each team resets on the display at the next stop. The team keeps all the money it earned. Five seconds before the zone moves, look for the next destination on the radar. Hold **Tab** to compare the pilots.

The ship brakes automatically when you release thrust. Hold the forward key or boost until you can reach a rock, then release to slow down.

A gold ore symbol beside a red diamond marks a rival miner. Red ticks identify the last attacker in view. On the radar, forward is up. A ship above the base of its line is higher than you. A ship below it is lower.

Only the cutter can mine. It also damages a ship that crosses the beam. Pulses hit ships harder. A solid rock can block either tool. Destroying a rival pays **$10K** plus **$10K per rock or piece** the rival has mined since launch. The maximum is **$50K**. The rival keeps their cash and must fly back with a fresh bounty. A crash pays nothing.

## Controls

| Action | Mouse and keyboard |
|---|---|
| Steer | Mouse or arrow keys |
| Thrust and reverse | W and S |
| Strafe | A and D |
| Rise and dive | Space and Ctrl or C |
| Roll | Q and E |
| Boost | Shift |
| Cut an asteroid | Hold left mouse or F |
| Fire pulses | Hold right mouse or R |
| Change between chase and cockpit | V |
| Check teams and earnings | Hold Tab |
| Pause solo play or open the flight menu | Esc |

On a touch screen, use the stick to move and drag to steer. Hold the tool and boost buttons to operate them. Tap the camera to change view.

If the pointer stays visible, move it to the edge of the game window to keep turning. Open **Settings** to adjust sensitivity, vertical aim, motion, music and sound. **Reduce motion** limits camera shake, roll and boost effects.

**Auto** adjusts the 3D resolution if the frame rate stays low. The flight display stays sharp. **High** keeps the detailed lighting, reflections and higher resolution. **Low** reduces shadow detail and simplifies distant ships. Use it if flight feels slow on your device.

## Build a fleet

The flight display shows your earnings for this round. The hangar shows the cash you can spend across matches. You keep your earnings even if you leave early. Spending does not reduce your team’s total or your earnings on the standings.

Press **Esc** during a match and select **Hangar**. Buy a ship on your team and select **Equip**, or upgrade one you own. The active ship stays in flight. Your selection takes effect when you relaunch after a loss or start the next round. Check **Active** and **Queued** in the flight menu. Solo play pauses in the hangar. In a peer match, the clock runs and other pilots can still attack your ship.

Stay for a win and get an extra **$1M** if you earned cash that round. The final standings rank each team by flight earnings before this personal bonus. In a peer room, select **Show AI** to include all pilots. Both free ships remain available.

| Class | Helion | Umbra | Price per ship | Strength |
|---|---|---|---:|---|
| Vanguard | Kestrel | Wraith | Free | Balanced flight and armor |
| Interceptor | Swift | Talon | $1M | Speed and pulse damage |
| Miner | Mantis | Reaver | $1.8M | Fast cutting |
| Heavy | Bastion | Onyx | $2.8M | Armor and shields |

Each ship has separate upgrades for armor, engine, cutter and pulse power. The three levels cost $300K, $700K and $1.4M. Each level adds 5% of the base rating. A cutter upgrade speeds up mining. A pulse upgrade increases the damage both tools do to ships. Equipment changes apply on the next launch.

In a peer room, both sides can refit between rounds. Stay on the same team for the rematch. Guests can select **Ready** after refitting. Opening the hangar clears that signal. The host sees how many guests are ready and can start the next round at any time. If a change arrives too late for launch, the game keeps the purchase and sends the selection again at the next result.

The browser stores cash, purchases and the selected ship locally. Your solo and peer games share this career. Clearing site data removes it. If the browser blocks storage, progress lasts until you reload or close the page.

If you played an earlier version, close its tabs first. The game converts previous balances at $1,000 per old credit and keeps your ships and upgrades. A later change in the old game will stay in its separate save.

### Transfer a career

The browser keeps different saves for different addresses, including `localhost` and your LAN address. Use a backup to move your fleet between devices or servers.

1. Select your callsign on the title screen. Select **Export career** to download `beltbreakers-career.json`.
2. On the other device or address, select the callsign and **Import career**. Choose the file.
3. Check both balances, the ship and upgrade counts and the selected craft. **Replace career** overwrites the current fleet and balance. **Cancel** keeps them. The callsign and flight settings stay on the device.

The backup includes a checksum to detect accidental changes. A player can copy a file. Use trusted peer rooms.

## Art and sound

The game includes eight [ships](public/fleet/) and their [cockpits](public/cockpits/). See the [sky credits](public/sky/credits.txt) and [third-party notices](public/NOTICE.txt).

## Verification

```sh
npm test
npm run build
npx playwright install chromium
npm run test:controls
npm run test:menu
npm run test:webrtc
npm run test:audio
```

With the production server running, use `npm run test:playwright` for the solo, peer, purchase and touch tests. Use `npm run test:tutorial` for the desktop and touch lessons, skip, replay and a guest invitation. The browser checks require a local socket. The rendered checks require WebGL 2. The audio test renders a sequence in Chromium and checks the change from pulses on rock to hits on a rival.

Run `node tests/browser/fleet.mjs http://127.0.0.1:4173/` to inspect each ship in the hangar and in flight. This test uses a new browser profile and a copy of the earnings from an earlier match.

To repeat the full browser match, start a development server on an unchanged checkout. Use the actual address it prints. The test records the host tab with game sound. It requires Chromium, FFmpeg and ffprobe. Allow one complete round. The report goes to `test-results/match-<timestamp>/`.

```sh
node tests/browser/match.mjs http://127.0.0.1:5173/
```
