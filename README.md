# FARE / FAIR: the price of a step-free route

<!-- TODO: this README is the group report (about 2000 words). Check the word count before submitting. -->

FARE / FAIR is a ticket machine for the Pudding Mill Lane entrance of Queen Elizabeth
Olympic Park. Pick a venue with the dial and it shows how much further the step-free
walk is than the shortest one: **FAIR** (no extra) or **FARE** (+N m). A digital twin, a
3D map of the park on the web, mirrors the machine live.

|                              Pick a venue                               |                          Print a ticket                           |                        Open the twin                         |
| :---------------------------------------------------------------------: | :---------------------------------------------------------------: | :----------------------------------------------------------: |
| <img src="docs/images/screen_stadium_live_2026-12-08.jpg" height="220"> | <img src="docs/images/ticket_stadium_2026-12-08.jpg" height="220"> | <img src="docs/images/twin_stadium_2026-12-08.png" height="220"> |

- **Leaflet page:** https://dev-r.github.io/casa0019-fare/
- **Digital twin:** https://dev-r.github.io/casa0019-fare/twin/
- **Group:** TODO: group name and members.

## Concept

TODO: the problem and who it affects, with references (strand: People, Place &
Transformation).

TODO: the aim in one bold sentence, and why the extra distance is shown as a fare.

The data is the walking distance from Pudding Mill Lane to five venues, by the shortest
route and by the step-free route, from OpenStreetMap [1] routed with Valhalla [2]
(8 Dec 2026; map data, not a measured walk, no slopes):

| Venue            | Shortest (m) | Step-free (m) | Extra (m) |  Result  | Without the park lift (m) |
| ---------------- | :----------: | :-----------: | :-------: | :------: | :-----------------------: |
| Aquatics Centre  |     1113     |     1292      |   +179    | **FARE** |           1328            |
| London Stadium   |     667      |      710      |    +43    | **FARE** |           1140            |
| The Orbit        |     888      |      976      |    +88    | **FARE** |             –             |
| VeloPark         |     2226     |     2260      |    +34    | **FARE** |             –             |
| Copper Box Arena |     1616     |     1616      |     0     | **FAIR** |             –             |

## Design

Turn the dial to a venue. The screen, a needle (0 to 500 m) and a sound all give the
result, so it does not rely on sight alone. Press PRINT for a ticket with a QR code that
opens the leaflet page for that venue, which links to the twin. If a lift on the
step-free route breaks, the result changes live.

TODO: block diagram and design choices, with references.

| Part           | What it does                                                                         |
| -------------- | ------------------------------------------------------------------------------------ |
| Ticket machine | ESP32-S3 with screen, dial, needle, buzzer and thermal printer                        |
| Lift bridge    | Node script: asks Transport for London (TfL) for lift faults [3] every 2 minutes and publishes them, with closure notices |
| Digital twin   | Web page: 3D map with both routes, directions, a What If switch for the park lift, and an AR view |
| Leaflet page   | One-page summary on GitHub Pages, from a template by vsigno [4]                       |

The parts talk through MQTT (publish / subscribe messages via a broker,
`mqtt.cetools.org`, run by UCL CASA) under `student/CASA0019/fare-fair/`: `lifts` from
the bridge, `machine` and `ticket` from the machine. The twin only reads, without a
login. To use another broker, change its address in `src/fare_machine/fare_machine.ino`,
`src/bridge/lift_bridge.js` and `src/twin/src/index.js`.

## Build

| Part                                                | Qty |
| --------------------------------------------------- | :-: |
| ESP32-S3 dev board (N16R8)                          |  1  |
| 2.8" ILI9341 SPI TFT screen                         |  1  |
| EC11 rotary encoder and knob                        |  1  |
| Push button (PRINT)                                 |  1  |
| Micro servo                                         |  1  |
| Passive piezo buzzer                                |  1  |
| CSN-A3 thermal printer and paper                    |  1  |
| 5 V supply for the servo, 5 to 9 V for the printer  |  –  |

Pins are in [`src/fare_machine/pins.h`](src/fare_machine/pins.h) and the wiring is in
[`tests/README.md`](tests/README.md). The servo and printer have their own supply, not
the board's 5V pin, with all grounds joined.

TODO: wiring diagram, enclosure (files in [`docs/enclosure`](docs/enclosure)) and photos.

<img src="docs/images/prototype_bench_2026-12-08.jpg" height="280">

## Code

| Folder                                 | What it is                                     | Setup                                          |
| -------------------------------------- | ---------------------------------------------- | ---------------------------------------------- |
| [`src/fare_machine`](src/fare_machine) | Machine firmware (Arduino, ESP32-S3)           | [README](src/fare_machine/README.md)           |
| [`src/bridge`](src/bridge)             | Lift bridge (Node)                             | [README](src/bridge/README.md), [Pi](src/bridge/PI_SETUP.md) |
| [`src/twin`](src/twin)                 | Digital twin and AR view (Vite + Babylon.js)   | [README](src/twin/README.md)                   |
| [`docs`](docs)                         | GitHub Pages: leaflet page and the built twin  | [README](docs/README.md)                       |
| [`tests`](tests)                       | One test sketch per part, and the test flow    | [README](tests/README.md)                      |

Secrets (WiFi, MQTT login, TfL key) go in git-ignored files: `arduino_secrets.h` for the
machine and `.env` for the bridge. Each folder has an example file to copy.

A GitHub Action ([`deploy-pages.yml`](.github/workflows/deploy-pages.yml)) builds the
twin and publishes `docs` on every push to `main`.

The bridge runs on a laptop or Pi on a network TfL accepts (TfL blocks the UCL
network; a phone hotspot works), or as a second Action
([`lift-bridge.yml`](.github/workflows/lift-bridge.yml)) that publishes every 2 hours.

## Testing

Each part was tested on its own before being combined; see
[`tests/README.md`](tests/README.md) and the full check in
[`tests/TEST_FLOW.md`](tests/TEST_FLOW.md).

TODO: measured results and user testing (who, what they did, what changed).

## Demo

TODO: demo video of the machine and the twin side by side.

To see a result change without a real fault: hold PRINT for 3 seconds (DEMO), run
`npm run fault` in `src/bridge`, or use the twin's What If switch.

## Room for progress

TODO: reflection.

Known limits:

- The park lift is not in TfL's feed, so only DEMO, `npm run fault` or What If flips it.
- Closure notices are copied by hand into `src/bridge/closures.json`.
- Distances are map data, not a measured walk.
- The AR view has not been tested on a phone yet.

## References

1. OpenStreetMap contributors. _OpenStreetMap_ (ODbL). https://www.openstreetmap.org
2. Valhalla. _Open source routing engine_. https://github.com/valhalla/valhalla
3. Transport for London. _Unified API_, Disruptions/Lifts/v2. https://api.tfl.gov.uk
4. vsigno. _Data Device Information template_, CASA0019, UCL CASA. https://codepen.io/vsigno/pen/bGJKRYz
5. TODO: CASA0019 workshop 7 example code (Babylon.js image tracking with 8th Wall): author, year, link.
6. TODO: literature for Concept and Design.

## Acknowledgements

- **Group:** TODO: who did what.
- **Base code:** the MQTT helpers, `imageTargets.js` and the AR page are adapted from the
  CASA0019 workshop 7 example code (UCL CASA) [5]. The machine's WiFi and MQTT code is
  adapted from Duncan Wilson's CASA0014 example sketch (UCL CASA).
- **Map data:** © OpenStreetMap contributors [1].

### Use of generative AI

Allowed in an assistive role (UCL Category 2). Claude (Anthropic) helped draft code and
documentation. TODO: which parts, and how the group checked and edited them.
