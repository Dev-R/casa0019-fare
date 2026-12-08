# FARE / FAIR: the price of a step-free route

<!-- TODO: this README is the group report (about 2000 words). Check the word count before submitting. -->

A ticket machine at the Pudding Mill Lane entrance of Queen Elizabeth Olympic Park.
Pick a venue with the dial and it shows how much further the step-free walk is than
the shortest one: **FAIR** (no extra) or **FARE** (+N m). A 3D digital twin on the web
mirrors the machine live.

|                              Pick a venue                               |                          Print a ticket                           |                        Open the twin                         |
| :---------------------------------------------------------------------: | :---------------------------------------------------------------: | :----------------------------------------------------------: |
| <img src="docs/images/screen_stadium_live_2026-12-08.jpg" height="220"> | <img src="docs/images/ticket_stadium_2026-12-08.jpg" height="220"> | <img src="docs/images/twin_stadium_2026-12-08.png" height="220"> |

- **Leaflet page:** https://dev-r.github.io/casa0019-fare/
- **Digital twin:** https://dev-r.github.io/casa0019-fare/twin/
- **Group:** TODO: group name and members.

## Concept

TODO: the problem, who it affects, and the aim in one bold sentence, with references
(strand: People, Place & Transformation).

Walking distances from Pudding Mill Lane, from OpenStreetMap [1] routed with
Valhalla [2] (map data, not a measured walk):

| Venue            | Shortest (m) | Step-free (m) | Extra (m) |  Result  |
| ---------------- | :----------: | :-----------: | :-------: | :------: |
| Aquatics Centre  |     1113     |     1292      |   +179    | **FARE** |
| London Stadium   |     667      |      710      |    +43    | **FARE** |
| The Orbit        |     888      |      976      |    +88    | **FARE** |
| VeloPark         |     2226     |     2260      |    +34    | **FARE** |
| Copper Box Arena |     1616     |     1616      |     0     | **FAIR** |

If the park lift on the Aquatics and Stadium routes is out, their step-free walks grow
to 1328 m and 1140 m.

## How it works

```mermaid
flowchart LR
    cron["GitHub Action<br/>every 2 hours"] -->|runs| bridge["Lift bridge<br/>(Node)"]
    tfl["TfL lift faults API"] -->|faults| bridge
    notes["closures.json"] -->|notices| bridge
    bridge -->|"lifts (retained)"| broker[("MQTT broker<br/>mqtt.cetools.org")]
    broker -->|lifts| machine["Ticket machine<br/>(ESP32-S3)"]
    machine -->|"machine, ticket"| broker
    broker -->|"lifts, machine"| twin["Digital twin<br/>(GitHub Pages)"]
    machine -->|"printed QR"| leaflet["Leaflet page<br/>(GitHub Pages)"]
    leaflet -->|link| twin
```

1. **Fetch.** A scheduled GitHub Action runs the lift bridge every 2 hours. The bridge
   asks Transport for London (TfL) for lift faults [3], keeps the ones near the park,
   adds any closure notice from `closures.json`, and stops. It can also run nonstop
   on a laptop or Raspberry Pi, checking every 2 minutes.
2. **Publish.** The bridge sends one retained message to the `lifts` topic on the MQTT
   broker. Retained means the broker keeps the latest message and hands it to anyone
   who connects later.
3. **Machine.** The ESP32 subscribes to `lifts`. A visitor turns the dial; the machine
   works out FAIR or FARE (using the longer route if a lift is out) and shows it on the
   screen, the needle and a sound. It publishes what it shows to `machine`, and each
   printed ticket to `ticket`.
4. **Ticket.** The ticket's QR code opens the leaflet page for that venue, which links
   to the twin.
5. **Twin.** The web page reads `lifts` and `machine` from the broker (read only, no
   login) and shows both routes on a 3D map, with directions, a What If switch for the
   park lift, and an AR view.

If no lift data arrives for 3 hours, the machine shows OFFLINE and uses the usual
routes. All topics start with `student/CASA0019/fare-fair/`.

TODO: design choices (why a ticket, a needle and sound), with references.

## Build

ESP32-S3 (N16R8), 2.8" ILI9341 TFT, EC11 rotary encoder, push button, micro servo,
passive piezo buzzer and a CSN-A3 thermal printer. The servo (5 V) and printer (5 to
9 V) have their own supply, with all grounds joined. Pins are in
[`src/fare_machine/pins.h`](src/fare_machine/pins.h), wiring in
[`tests/README.md`](tests/README.md).

TODO: wiring diagram, enclosure and photos.

<img src="docs/images/prototype_bench_2026-12-08.jpg" height="280">

## Code

| Folder                                 | What it is                                   |
| -------------------------------------- | -------------------------------------------- |
| [`src/fare_machine`](src/fare_machine) | Machine firmware (Arduino)                   |
| [`src/bridge`](src/bridge)             | Lift bridge (Node)                           |
| [`src/twin`](src/twin)                 | Digital twin and AR view (Vite + Babylon.js) |
| [`docs`](docs)                         | GitHub Pages: leaflet page and built twin    |
| [`tests`](tests)                       | Test sketches and the full test flow         |
| [`.github/workflows`](.github/workflows) | Deploy the pages; run the bridge every 2 hours |

Each folder's README has its setup steps. Secrets (WiFi, MQTT login, TfL key) go in
git-ignored files, or in GitHub repository secrets for the Action.

## Testing

Each part was tested alone before being combined ([`tests/TEST_FLOW.md`](tests/TEST_FLOW.md)).

TODO: measured results and user testing.

## Demo

TODO: demo video.

To see a result change without a real fault: hold PRINT for 3 seconds (DEMO), or use
the twin's What If switch.

## Room for progress

TODO: reflection.

- The park lift is not in TfL's feed, so only DEMO or What If flips it.
- Closure notices are copied by hand.
- TfL blocks the UCL network, so the bridge runs elsewhere.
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
- **Base code:** the MQTT helpers and AR page are adapted from the CASA0019 workshop 7
  example code (UCL CASA) [5]; the leaflet page from vsigno's template [4]; the
  machine's WiFi and MQTT code from Duncan Wilson's CASA0014 example sketch (UCL CASA).
- **Map data:** © OpenStreetMap contributors [1].

### Use of generative AI

Allowed in an assistive role (UCL Category 2). Claude (Anthropic) helped draft code and
documentation. TODO: which parts, and how the group checked them.
