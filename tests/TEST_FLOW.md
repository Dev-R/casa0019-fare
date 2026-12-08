# FARE / FAIR test flow

One pass through everything built so far, in the order the parts depend on
each other. Tick each line; write what you saw when it differs. Keep a
filled-in copy as the test record. Written 8 December 2026.

About 45 minutes. You need: the machine, the bench supply for the servo and
printer, a laptop with Node.js, a phone (for a hotspot and its camera), and
the printed AR panel.

## 0. Before power

- [ ] Servo supply reads 5 V (4.8 to 6 V). It must not be on the 9 V rail.
- [ ] Printer supply is 5 to 9 V, and all grounds are joined to the ESP32 ground.
- [ ] Paper is loaded. `src/fare_machine/arduino_secrets.h` and `src/bridge/.env` exist and show as ignored in `git status`.

## 1. Machine alone (no bridge needed)

Upload `src/fare_machine` (ESP32S3 Dev Module, USB CDC On Boot enabled, PSRAM OPI, Flash 16MB). Open Serial Monitor at 115200.

| # | Do | Expect | OK |
|---|----|--------|----|
| 1.1 | Power on | Screen: YOU ARE HERE, Pudding Mill Lane, "Turn the dial to pick a park venue". Needle at the FAIR end (0 m). Serial: `You are here: Pudding Mill Lane. Turn the dial.` | [ ] |
| 1.2 | Press PRINT now | One long low note, nothing prints. Serial: `Choose a venue first` | [ ] |
| 1.3 | One click clockwise | Tick sound. Aquatics Centre, FARE, +179 m. Needle about a third of the way | [ ] |
| 1.4 | Keep clicking clockwise | London Stadium +43 m FARE, The Orbit +88 m FARE, VeloPark +34 m FARE, Copper Box Arena +0 m FAIR, then Aquatics again. It never returns to the start screen | [ ] |
| 1.5 | Reset the board, one click anticlockwise | Goes straight to Copper Box Arena (FAIR, +0 m) | [ ] |
| 1.6 | Spin the dial fast both ways | One venue per click, none skipped, no needle twitch on the tick sound | [ ] |
| 1.7 | On London Stadium, press PRINT | Falling two-note tune. Ticket: Pudding Mill Lane to London Stadium, FARE, +43 m, date and time, QR code | [ ] |
| 1.8 | On Copper Box Arena, press PRINT | Rising tune. Ticket says FAIR | [ ] |
| 1.9 | Scan the Stadium QR | Link ends in `?v=stadium` (a 404 until GitHub Pages is on) | [ ] |
| 1.10 | On London Stadium, hold PRINT 3 s | High double beep, badge DEMO, +473 m, needle near the FARE end, "Lift out: near Stadium", "Demo fault, not real" | [ ] |
| 1.11 | Turn to Aquatics, then The Orbit | Aquatics +215 m. The Orbit stays +88 m (it does not use the lift) | [ ] |
| 1.12 | Hold PRINT 3 s again | Low double beep, DEMO off, values back to 1.3 and 1.4 | [ ] |

## 2. Network and the lift bridge

Laptop on your phone hotspot (TfL blocks requests from the UCL network). The machine stays on the WiFi set in its `arduino_secrets.h`. In `src/bridge`: `npm install` once.

| # | Do | Expect | OK |
|---|----|--------|----|
| 2.1 | Power the machine on when the bridge has not run for the last 10 minutes | Badge OFFLINE, "No live lift data", "Showing usual routes". Serial shows WiFi and `MQTT: connected` | [ ] |
| 2.2 | `npm run once` | Terminal shows a publish with `src tfl`. Within a few seconds the badge turns LIVE. Serial: `lifts: src tfl, 0 near the park` | [ ] |
| 2.3 | `npm run fault`, machine on London Stadium | Tune plays by itself, +473 m, "Lift out: near Stadium", "Backup route in use", badge stays LIVE | [ ] |
| 2.4 | `npm run station` | Stadium back to +43 m. Reason lines: "Station lift is out", "Pudding Mill Lane DLR" | [ ] |
| 2.5 | `npm run closure` | Reason lines: "Demo: Stadium paths", "closed for an event". Distances unchanged | [ ] |
| 2.6 | `npm run once` | Back to the normal reason line. This also clears the fake messages, which stay on the broker until replaced | [ ] |
| 2.7 | `npm start`, leave it running | A new message every 2 minutes; badge stays LIVE for the rest of the test | [ ] |
| 2.8 | Unplug the machine's WiFi (or switch its network off) for a minute, then restore | It reconnects on its own; no reset needed | [ ] |

## 3. Twin on the laptop

In `src/twin`: `npm install` once, then `npm run dev`. Open the https address it prints and accept the certificate warning (self-signed, local only).

| # | Do | Expect | OK |
|---|----|--------|----|
| 3.1 | Page loads | Street map of the park within about 20 s, five venue blocks with names, "You are here" pin, "Lift: working" marker | [ ] |
| 3.2 | Look at the top bar | "Machine: online" and "Lift data: live (N lift faults across TfL)" | [ ] |
| 3.3 | Turn the machine's dial ("Follow the ticket machine" ticked) | The twin flies to the same venue and shows the same FAIR or FARE and metres | [ ] |
| 3.4 | Reset the machine | The twin returns to the overview | [ ] |
| 3.5 | Click each venue button | Aquatics +179, Stadium +43, Orbit +88, VeloPark +34, Copper Box +0 FAIR. Both routes drawn; the lines sit on mapped paths | [ ] |
| 3.6 | On Stadium, tick "What if the park lift is out of service?" | +473 m, lift marker "Lift: OUT", teal route redrawn the long way round. The switch is hidden on Orbit, VeloPark and Copper Box | [ ] |
| 3.7 | Next, Back, and click a step in the list | Yellow dot and yellow segment move, camera follows, "Step n of N, x m to go" updates | [ ] |
| 3.8 | Read aloud, then Next | Each step is spoken | [ ] |
| 3.9 | Shortest / Step-free buttons | The guided route and the step list change; Shortest on Stadium includes "Take the stairs" and a Stairs label | [ ] |
| 3.10 | Use my location (allow it) | Away from the park: "You are x km from this route…". No error | [ ] |
| 3.11 | Press PRINT on the machine | The twin shows "Ticket printed at hh:mm: venue, result" | [ ] |
| 3.12 | Machine DEMO on (hold PRINT), twin following | Twin shows +473 m and "Lift: OUT" | [ ] |
| 3.13 | `npm run station`, then `npm run closure`, then `npm run once` in the bridge | An orange notice appears at the top of the panel for each, then disappears | [ ] |
| 3.14 | Open `…/?v=orbit` | Opens on The Orbit with "Follow the ticket machine" unticked | [ ] |
| 3.15 | Tab through the page with the keyboard only | Every button reachable, with a visible yellow focus ring | [ ] |

## 4. Published pages and phone

`git push` to `main`. Once only, on GitHub: Settings, Pages, Source: GitHub Actions. Wait for the "Deploy pages" workflow to show a green tick.

| # | Do | Expect | OK |
|---|----|--------|----|
| 4.1 | Open `https://dev-r.github.io/casa0019-fare/` | The leaflet page | [ ] |
| 4.2 | Scan a fresh Stadium ticket with the phone | Leaflet page with "Your ticket: open the 3D map with directions" | [ ] |
| 4.3 | Tap that link | Twin opens on London Stadium; the panel is a sheet over the lower half, the route visible above it | [ ] |
| 4.4 | Repeat 3.6 to 3.8 on the phone | Same results; buttons easy to hit with a thumb | [ ] |
| 4.5 | At the park (or anywhere on a route): Use my location | Blue dot on the map; the current step jumps to the one nearest you | [ ] |

## 5. AR view (first real test)

Print `src/twin/public/targets/fare-fair-panel.jpg` at A5 or larger and fix it flat to the machine. On the phone open `https://dev-r.github.io/casa0019-fare/twin/ar.html` and allow the camera.

| # | Do | Expect | Saw | OK |
|---|----|--------|-----|----|
| 5.1 | Page loads | Camera picture, "Point at the panel on the machine" card | | [ ] |
| 5.2 | Point at the panel, whole panel in view | Card disappears, a small park appears on the panel | | [ ] |
| 5.3 | Note orientation | Map flat on the panel, buildings rising towards you, text readable. Write down if it is upside down, mirrored, edge-on or behind the panel | | [ ] |
| 5.4 | Note size, then use + and − | Park roughly the width of the panel or a bit wider; buttons resize it | | [ ] |
| 5.5 | Turn the machine's dial | Top bar and the route on the model change to the machine's venue | | [ ] |
| 5.6 | Move the phone away and back | Model hides, the card returns, then the model comes back | | [ ] |

Orientation and size are expected to need one adjustment: use the "Saw" column for 5.3 and 5.4 to change the rotation and `MODEL_SCALE` in `src/twin/src/utils/arContent.js`.

## 6. Whole journey, as a visitor

Hand the machine to someone who has not seen it. Say only "find out how to get to the stadium". Do not help.

- [ ] They understood the start screen without help.
- [ ] They found the dial and the PRINT button.
- [ ] They could say what FARE +43 m means.
- [ ] They scanned the ticket and reached the directions.
- [ ] Time from first touch to directions on the phone: ______
- [ ] What confused them (their words): ______

## Known limits (not failures)

- TfL's feed does not include the park lift, so only DEMO, `npm run fault` or What If flips a result.
- Closure notices come from the hand-kept `src/bridge/closures.json`.
- The bridge must keep running on a network TfL accepts, or the machine shows OFFLINE after 10 minutes.
- Distances are map data, not a measured walk; slopes are not in the data.
- Station and closure notices are not shown on the start screen, only once a venue is chosen.
