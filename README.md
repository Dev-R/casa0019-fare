# FARE / FAIR: the price of a step-free route

<!-- TODO: two or three sentences of context with references. This README is also the group report (about 2000 words). -->

A ticket machine at the Pudding Mill Lane entrance of Queen Elizabeth Olympic Park. It
shows how much further the step-free walk to a venue is than the shortest one, prints it
on a ticket, and the ticket opens a live digital twin and an AR map of the walk.

<p align="center"><img src="docs/images/machine_front_2026-12-16.jpg" height="420"></p>

|                              Pick a venue                               |                          Print a ticket                           |                        Open the twin                         | Scan the ticket |
| :---------------------------------------------------------------------: | :---------------------------------------------------------------: | :----------------------------------------------------------: | :---: |
| <img src="docs/images/screen_stadium_live_2026-12-08.jpg" height="220"> | <img src="docs/images/ticket_stadium_2026-12-08.jpg" height="220"> | <img src="docs/images/twin_stadium_2026-12-08.png" height="220"> | <img src="docs/images/ar_stadium_map_2026-12-16.jpg" height="220"> |
|          Turn the dial; FAIR or FARE (+N m, +N min) and the needle          |                 Press PRINT; the ticket has a QR                  |              The 3D map shows both routes live               | Point the phone at the ticket: the walk in AR |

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

<!-- TODO: references for the problem (who it affects, how many). -->

The park was built to be step-free, but the shortest walk between two places often is
not: it takes stairs or a bridge, and the step-free walk goes round. A visitor using a
wheelchair, a buggy or a walking aid pays that difference in distance and time, and it
grows when a lift is out of order or an event closes part of the park. Signs show
neither.

**Aim: make the hidden cost of a step-free route visible at the moment a visitor chooses
where to go, as a single answer: FAIR (no extra walk) or FARE (an extra price, in metres
and minutes).**

| Venue            | Shortest | Step-free | Extra  | Extra time |  Result  |
| ---------------- | :------: | :-------: | :----: | :--------: | :------: |
| Aquatics Centre  |  1113 m  |  1292 m   | +179 m |   +3 min   | **FARE** |
| London Stadium   |  667 m   |   710 m   | +43 m  |   +1 min   | **FARE** |
| The Orbit        |  888 m   |   976 m   | +88 m  |   +2 min   | **FARE** |
| VeloPark         |  2226 m  |  2260 m   | +34 m  |   +1 min   | **FARE** |
| Copper Box Arena |  1616 m  |  1616 m   |   0    |     0      | **FAIR** |

Walks from Pudding Mill Lane, from OpenStreetMap [1] routed with Valhalla [2]. Times use
60 m a minute, rounded up. The Aquatics Centre and Stadium step-free routes use a park
lift; with it out of order, the Stadium's step-free walk becomes +473 m (+8 min).

## Design

![System diagram](docs/svg/architecture.svg)

|  #  | Block          | What it does                                                                                     |
| :-: | -------------- | ------------------------------------------------------------------------------------------------ |
|  1  | Data           | Every 15 minutes a GitHub Action runs the lift bridge: it asks TfL for lift faults [3] and adds any park closure notice. |
|  2  | Network        | The bridge publishes to an MQTT broker, which keeps the latest message for anyone who connects.   |
|  3  | Ticket machine | Reads the lift data, works out FAIR or FARE, and shows it on the screen, the needle and a sound.  |
|  4  | Visitor        | Turns the dial, presses PRINT, and scans the ticket's QR code.                                    |
|  5  | Web            | The QR opens the digital twin at that venue: both routes on a 3D map, live. Its AR view lays the park on the picture printed on the ticket. |

### Design choices

<!-- TODO: references for these choices. -->

- **One question, one answer.** The machine asks only "where are you going?" (one dial)
  and answers with one word, FAIR or FARE, so it can be read at a glance by anyone.
- **The same answer three ways.** The word and numbers on the screen, the needle on a
  dial printed in minutes (0 to 30+), and a sound (rising notes for FAIR, falling notes
  for FARE). A visitor who cannot read the screen can still hear or see the result.
- **Minutes as well as metres.** Metres are exact but hard to feel; minutes are what a
  visitor plans with. The screen and ticket show both (`+43 m`, `+1 min`).
- **A ticket to take away.** A ticket machine is a familiar thing at a park entrance.
  The printed ticket keeps the answer, the date and whether the lift data was live, and
  carries both the QR code to the twin and the picture the AR view tracks.
- **Touch, not only sight.** The PRINT button is large with raised dots and a raised
  label; the knob is knurled and has a raised pointer.
- **Live, but honest.** The screen and ticket say LIVE, DEMO or OFFLINE, so a result
  from old data is never shown as current.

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

<!-- TODO: enclosure design files in docs/enclosure (STL and Fusion), and an inside photo. -->

The case is 3D printed in white, with a blue rail that leads the eye from the dial to the
screen, PRINT and the ticket slot. The gauge sits in a round hood at the back, with the
printed minutes face and the servo needle. The back panel has the printer's own 9 V
socket, labelled "PRINTER ONLY", and vents.

| Front | Top | Side | Back |
| :---: | :---: | :---: | :---: |
| <img src="docs/images/machine_front_2026-12-16.jpg" height="240"> | <img src="docs/images/machine_top_2026-12-16.jpg" height="240"> | <img src="docs/images/machine_side_2026-12-16.jpg" height="240"> | <img src="docs/images/machine_back_2026-12-16.jpg" height="240"> |

### Putting it together

<!-- TODO: assembly steps. -->

1. Build and test each part alone on the bench with the sketches in [`tests`](tests).
2. Upload [`src/fare_machine`](src/fare_machine) and check the screen, dial, needle and
   printer together on the bench.
3. Fit the parts in the case. The screen is mounted upside down, so the firmware turns
   the picture (`setRotation(3)` in `screen.ino`).
4. Line the needle up with the printed face from the Serial Monitor (`fair`, `fare`,
   `+15 min`, see [`src/fare_machine`](src/fare_machine/README.md)), and set the three
   angles in `gauge.ino` to match.

<img src="docs/images/prototype_bench_2026-12-08.jpg" height="280">

## The code

| Folder                                 | What it is                              |
| -------------------------------------- | --------------------------------------- |
| [`src/fare_machine`](src/fare_machine) | Machine firmware (Arduino)              |
| [`src/bridge`](src/bridge)             | Lift bridge (Node)                      |
| [`src/twin`](src/twin)                 | Digital twin and AR view (Babylon.js [6], 8th Wall [7]) |
| [`src/sim`](src/sim)                   | Park simulator (Node, GitHub Action)    |
| [`routing`](routing)                   | Router, park data and the Dabo add-on   |
| [`docs`](docs)                         | Leaflet page and built twin (GitHub Pages) |

### Synthetic park data: Dabo, then a serverless simulator

TfL publishes station lifts, but the park publishes nothing about its own lifts, event-day
closures, flooding, Blue Badge bays or the Park Mobility buggy. We simulate those.

1. **Designed and tested in Dabo.** We built the park model as an add-on to Dabo, UCL CASA's
   synthetic MQTT publisher [5]: one simulated device per feature in the park GeoJSON [11, 12] (7 lifts,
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

### The AR view

The ticket's QR opens the twin at that venue; its AR button opens the camera. Pointed at
the picture printed under the QR, the phone lays a small map of the walk on the ticket:

- both routes, with the stairs that make the shortest one not step-free marked,
- two runners that leave together at the same pace, so the step-free one arrives later
  by exactly the extra distance,
- walking times, a scale bar, a north arrow and a sharp street map of just that area [8],
- a read-aloud button [9], and touch gestures to turn, tilt and resize the map.

The picture on the ticket ([`ar_target.h`](src/fare_machine/ar_target.h)) is a dense
pattern of small squares, chosen because the tracker needs many sharp corners; a bold,
simple logo tracked poorly. Details are in [`src/twin`](src/twin/README.md#ar-view).

### Setting it up

Each folder's README has its steps. Secrets go in git-ignored files
(`arduino_secrets.h`, `.env`) or in GitHub repository secrets.

## Test scripts

Each part was tested alone before being combined: see [`tests`](tests) and
[`TEST_FLOW.md`](tests/TEST_FLOW.md).

<!-- TODO: measured results and user testing. -->

## Demo

[![Watch the FARE / FAIR demo video](docs/media/fare_demo_poster.jpg)](https://dev-r.github.io/casa0019-fare/media/fare_demo.mp4)

[Watch the demo video](https://dev-r.github.io/casa0019-fare/media/fare_demo.mp4) (3 minutes).

## Room for Progress

### Known limitations

- **The park lift is not in TfL's feed**, so on the machine only DEMO flips it. On
  the twin, What If or the park simulator can.
- **Closure notices are copied by hand.**
- **TfL blocks the UCL network**, so the bridge runs elsewhere.
- **One starting point.** The machine only knows Pudding Mill Lane; another entrance
  needs its own routes and its own machine.
- **Distances come from map data**, not a measured walk, and the walking pace is one
  number (60 m a minute) for everyone.
- **AR tracking needs a flat, well-lit ticket.** The touch gestures correct small errors
  but do not fix poor tracking.

### Next steps

- Ask the park for its lift and closure data, or a feed, instead of simulating it.
- Let visitors choose a walking pace (or a wheelchair speed) so the minutes fit them.
- Add a second starting point, and audio output on the machine itself.
- Test with wheelchair users, buggy users and visitors with low vision, and record what
  they change.

## References

1. OpenStreetMap contributors. _OpenStreetMap_. https://www.openstreetmap.org
2. Valhalla. _Open source routing engine_. https://github.com/valhalla/valhalla
3. Transport for London. _Unified API_. https://api.tfl.gov.uk
4. Signorelli, V. (vsigno). _Data Device Information template_. https://codepen.io/vsigno/pen/bGJKRYz
5. Signorelli, V. (vsigno, UCL CASA). _Dabo: Data in a Box, a customizable MQTT publisher for synthetic data_. https://github.com/ucl-casa-ce/dabo

6. Babylon.js. _A powerful, beautiful, simple and open game and rendering engine_. https://www.babylonjs.com
7. Niantic Spatial, Inc. (2026). _8th Wall Engine (distributed binary)_, `@8thwall/engine-binary` version 1.0.0. https://github.com/8thwall/engine
8. OpenStreetMap Foundation. _Tile usage policy_. https://operations.osmfoundation.org/policies/tiles/
9. MDN. _Web Speech API_. https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API
10. Signorelli, V. (UCL CASA) (n.d.). _07: Interact and Control_, CASA0019 workshop example code. Module teaching materials (accessed December 2026)
11. Queen Elizabeth Olympic Park (2024). _Park map, September 2024 update_. https://www.queenelizabetholympicpark.co.uk/sites/default/files/attachments/PARK%20MAP_SEP%202024%20update.pdf (accessed December 2026)
12. AccessAble (n.d.). _Queen Elizabeth Olympic Park access guide_. https://www.accessable.co.uk/london-borough-of-newham/access-guides/queen-elizabeth-olympic-park (accessed December 2026)

<!-- TODO: literature. -->

## Acknowledgements

- **Base code:** MQTT helpers and AR page adapted from the CASA0019 workshop 7 example
  code (UCL CASA) [10]; leaflet page from vsigno's template [4]; WiFi and MQTT from Duncan
  Wilson's CASA0014 sketch.
- **Map data:** © OpenStreetMap contributors, available under the Open Database License
  (https://www.openstreetmap.org/copyright).
- **Lift faults:** Powered by TfL Open Data. Contains OS data © Crown copyright and database
  rights 2016 and Geomni UK Map data © and database rights [2019].
- **AR engine:** the 8th Wall Engine [7] was created by Niantic Spatial, Inc. Copyright © 2026
  Niantic Spatial, Inc. All rights reserved. It is licensed under the XR Engine License Agreement
  (https://github.com/8thwall/engine/blob/main/LICENSE), which disclaims all warranties.
- **AI assistance:** Claude (Anthropic) helped draft code and documentation.
  <!-- TODO: how the group tested and edited it. -->
