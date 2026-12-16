# FARE / FAIR: the price of a step-free route

<!-- TODO: two or three sentences of context with references. This README is also the group report (about 2000 words). -->

A ticket machine at the Pudding Mill Lane entrance of Queen Elizabeth Olympic Park. It
shows how much further the step-free walk to a venue is than the shortest one.

|                              Pick a venue                               |                          Print a ticket                           |                        Open the twin                         |
| :---------------------------------------------------------------------: | :---------------------------------------------------------------: | :----------------------------------------------------------: |
| <img src="docs/images/screen_stadium_live_2026-12-08.jpg" height="220"> | <img src="docs/images/ticket_stadium_2026-12-08.jpg" height="220"> | <img src="docs/images/twin_stadium_2026-12-08.png" height="220"> |
|                   Turn the dial; FAIR or FARE (+N m)                    |                 Press PRINT; the ticket has a QR                  |              The 3D map shows both routes live               |

[Leaflet page](https://dev-r.github.io/casa0019-fare/) · [Digital twin](https://dev-r.github.io/casa0019-fare/twin/)

<!-- TODO: group name and members -->

## Contents

- [Concept](#concept)
- [Design](#design)
- [Bringing it together](#bringing-it-together)
- [The code](#the-code)
- [Test scripts](#test-scripts)
- [Demo](#demo)
- [Room for Progress](#room-for-progress)
- [References](#references)
- [Acknowledgements](#acknowledgements)

## Concept

<!-- TODO: the problem, who it affects, and the aim in bold. -->

| Venue            | Shortest | Step-free | Extra  |  Result  |
| ---------------- | :------: | :-------: | :----: | :------: |
| Aquatics Centre  |  1113 m  |  1292 m   | +179 m | **FARE** |
| London Stadium   |  667 m   |   710 m   | +43 m  | **FARE** |
| The Orbit        |  888 m   |   976 m   | +88 m  | **FARE** |
| VeloPark         |  2226 m  |  2260 m   | +34 m  | **FARE** |
| Copper Box Arena |  1616 m  |  1616 m   |   0    | **FAIR** |

Walks from Pudding Mill Lane, from OpenStreetMap [1] routed with Valhalla [2].

## Design

![System diagram](docs/svg/architecture.svg)

|  #  | Block          | What it does                                                                                     |
| :-: | -------------- | ------------------------------------------------------------------------------------------------ |
|  1  | Data           | Every 15 minutes a GitHub Action runs the lift bridge: it asks TfL for lift faults [3] and adds any park closure notice. |
|  2  | Network        | The bridge publishes to an MQTT broker, which keeps the latest message for anyone who connects.   |
|  3  | Ticket machine | Reads the lift data, works out FAIR or FARE, and shows it on the screen, the needle and a sound.  |
|  4  | Visitor        | Turns the dial, presses PRINT, and scans the ticket's QR code.                                    |
|  5  | Web            | The QR opens the digital twin at that venue: both routes on a 3D map, live. Its AR view lays the park on the picture printed on the ticket. |

<!-- TODO: design choices (why a ticket, a needle and sound), with references. -->

## Bringing it together

### What you need

| Part                                     | Qty |
| ---------------------------------------- | :-: |
| ESP32-S3 dev board (N16R8)               |  1  |
| 2.8" ILI9341 SPI TFT screen              |  1  |
| EC11 rotary encoder and knob             |  1  |
| Push button                              |  1  |
| Micro servo                              |  1  |
| Passive piezo buzzer                     |  1  |
| CSN-A3 thermal printer and paper         |  1  |
| 5 V supply (servo), 5 to 9 V (printer)   |  –  |

### Wiring

<!-- TODO: docs/svg/wiring.svg -->

Pins are in [`pins.h`](src/fare_machine/pins.h). The servo and printer have their own
supply, not the board's 5V pin, with all grounds joined.

### The box

<!-- TODO: enclosure, files in docs/enclosure, outside and inside photos. -->

### Putting it together

<!-- TODO: assembly steps and photos. -->

<img src="docs/images/prototype_bench_2026-12-08.jpg" height="280">

## The code

| Folder                                 | What it is                              |
| -------------------------------------- | --------------------------------------- |
| [`src/fare_machine`](src/fare_machine) | Machine firmware (Arduino)              |
| [`src/bridge`](src/bridge)             | Lift bridge (Node)                      |
| [`src/twin`](src/twin)                 | Digital twin and AR view (Babylon.js)   |
| [`src/sim`](src/sim)                   | Park simulator (Node, GitHub Action)    |
| [`routing`](routing)                   | Router, park data and the Dabo add-on   |
| [`docs`](docs)                         | Leaflet page and built twin (GitHub Pages) |

### Synthetic park data: Dabo, then a serverless simulator

TfL publishes station lifts, but the park publishes nothing about its own lifts, event-day
closures, flooding, Blue Badge bays or the Park Mobility buggy. We simulate those.

1. **Designed and tested in Dabo.** We built the park model as an add-on to Dabo, UCL CASA's
   synthetic MQTT publisher [5]: one simulated device per feature in the park GeoJSON (7 lifts,
   1 event zone, 12 event roads, 11 flood zones), with demo scenarios switched live through
   `scenario.txt`. We tested it end to end with the router on 10 Dec 2026
   ([`routing/README.md`](routing/README.md)). Our Dabo fork ([`routing/dabo`](routing/dabo),
   submodule) adds a real-time clock, instant scenario switching and a steady MQTT connection;
   [`routing/dabo-addon`](routing/dabo-addon) installs the park sensor types into it.
2. **Run serverless for the public twin.** Dabo needs a computer left running, and the twin
   should work for anyone at any time. So we ported the model to a small Node script,
   [`src/sim`](src/sim), that a GitHub Action runs every 15 minutes. It keeps its state on
   the broker, so nothing needs hosting, and it adds the Blue Badge bays and the buggy.

Both runners read the same settings, [`routing/data/model.json`](routing/data/model.json)
(failure rates, repair times, event and flood settings), and the same
[`scenarios.json`](routing/data/scenarios.json), so they are one model with two runners.
Dabo remains the place to experiment: change a number in `model.json` or a rule in the add-on,
force a scenario, and watch the router's step-free times change.

### Setting it up

Each folder's README has its steps. Secrets go in git-ignored files
(`arduino_secrets.h`, `.env`) or in GitHub repository secrets.

## Test scripts

Each part was tested alone before being combined: see [`tests`](tests) and
[`TEST_FLOW.md`](tests/TEST_FLOW.md).

<!-- TODO: measured results and user testing. -->

## Demo

<!-- Demo video: in the GitHub editor, drag the .mp4 onto this line -->

## Room for Progress

### Known limitations

- **The park lift is not in TfL's feed**, so only DEMO or the twin's What If flips it.
- **Closure notices are copied by hand.**
- **TfL blocks the UCL network**, so the bridge runs elsewhere.

### Next steps

<!-- TODO -->

## References

1. OpenStreetMap contributors. _OpenStreetMap_. https://www.openstreetmap.org
2. Valhalla. _Open source routing engine_. https://github.com/valhalla/valhalla
3. Transport for London. _Unified API_. https://api.tfl.gov.uk
4. vsigno. _Data Device Information template_. https://codepen.io/vsigno/pen/bGJKRYz
5. vsigno (UCL CASA). _Dabo: Data in a Box, a customizable MQTT publisher for synthetic data_. https://github.com/ucl-casa-ce/dabo

<!-- TODO: workshop 7 example code (author, year, link) and literature. -->

## Acknowledgements

- **Base code:** MQTT helpers and AR page adapted from the CASA0019 workshop 7 example
  code (UCL CASA); leaflet page from vsigno's template [4]; WiFi and MQTT from Duncan
  Wilson's CASA0014 sketch.
- **AI assistance:** Claude (Anthropic) helped draft code and documentation.
  <!-- TODO: how the group tested and edited it. -->
