# FARE / FAIR: the price of a step-free route

<!-- TODO: this README is the group report (PDF, about 2000 words). Check the word count before submitting. -->

TODO: two or three sentences of context with references: why step-free access in
Queen Elizabeth Olympic Park matters, and for whom (strand: People, Place &
Transformation).

FARE / FAIR is a ticket machine for the Pudding Mill Lane entrance of the park. It
compares the shortest walk with the step-free walk to five venues and shows the extra
metres: **FAIR** (no extra) or **FARE** (+N m). It has a digital twin: a web page with a
3D map of the park that mirrors what the machine shows, live.

|                              Pick a venue                               |                          Print a ticket                           |                        Open the twin                         |
| :---------------------------------------------------------------------: | :---------------------------------------------------------------: | :----------------------------------------------------------: |
| <img src="docs/images/screen_stadium_live_2026-12-08.jpg" height="220"> | <img src="docs/images/ticket_stadium_2026-12-08.jpg" height="220"> | <img src="docs/images/twin_stadium_2026-12-08.png" height="220"> |
|              Turn the dial; the screen and needle show the gap              |              Press PRINT; the ticket carries a QR code              |          The 3D map shows both routes           |

- **Leaflet page:** https://dev-r.github.io/casa0019-fare/
- **Digital twin:** https://dev-r.github.io/casa0019-fare/twin/
- **Repository:** https://github.com/Dev-R/casa0019-fare

**Group:** TODO: group name and members.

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

TODO: context. What is the problem, who is affected, and what does the literature say?
Add references.

TODO: aims. What should a visitor understand after using the machine? One or two
sentences, with the main one in bold as the project's claim.

TODO: why a ticket machine. Explain the FARE (a price) / FAIR (no extra) idea and why
the extra distance is shown as a fare.

The data is the walking distance from Pudding Mill Lane to each venue, by the shortest
route and by the step-free route [1, 2]:

| Venue            | Shortest (m) | Step-free (m) | Extra (m) |  Result  | Step-free without the park lift (m) |
| ---------------- | :----------: | :-----------: | :-------: | :------: | :---------------------------------: |
| Aquatics Centre  |     1113     |     1292      |   +179    | **FARE** |                1328                 |
| London Stadium   |     667      |      710      |    +43    | **FARE** |                1140                 |
| The Orbit        |     888      |      976      |    +88    | **FARE** |                  –                  |
| VeloPark         |     2226     |     2260      |    +34    | **FARE** |                  –                  |
| Copper Box Arena |     1616     |     1616      |     0     | **FAIR** |                  –                  |

Source: OpenStreetMap [1] routed with Valhalla [2] on 8 Dec 2026. This is map data, not
a measured walk, and slopes are not in the data.

## Design

The dial stands in for the choice of venue. Turning it moves through the five venues,
and the screen, the needle and a sound all give the same result.

```mermaid
flowchart LR
    A[Turn the dial] --> B[Screen and needle show the extra metres]
    B --> C[Press PRINT for a ticket]
    C --> D[Scan the QR to open the twin]
```

The needle gauge runs from 0 to 500 m: 0 m points at FAIR and the far end at FARE. When
a lift on the step-free route is out, the machine uses the longer route round it, so
the result can change while you watch.

TODO: block diagram (`docs/svg/architecture.svg`).

TODO: design choices. Why a needle, a ticket and sound, with references (data
visualisation and physicalisation literature).

|  #  | Block           | What it does                                                                                                                        |
| :-: | --------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
|  1  | Visitor         | Turns the dial to a venue and presses PRINT.                                                                                        |
|  2  | Ticket machine  | Works out FAIR or FARE for that venue and shows it on the screen, the needle, a sound and a printed ticket.                         |
|  3  | Lift bridge     | Asks Transport for London (TfL) for lift faults [3] every 2 minutes and publishes them to MQTT, with hand-kept closure notices from `closures.json`. |
|  4  | Network         | MQTT broker `mqtt.cetools.org`, base topic `student/CASA0019/fare-fair/`.                                                           |
|  5  | Digital twin    | A 3D map with both routes, turn-by-turn directions, a What If switch (pretend the park lift is out and see the detour) and an augmented reality (AR) view. It only reads from the broker. |
|  6  | Leaflet page    | A one-page summary of the device on GitHub Pages ([`docs/index.html`](docs/index.html)), built on a "Data Device Information" template by vsigno [4]. Opened with `?v=<venue>`, it also shows that venue's distances. |

The parts talk through MQTT, a lightweight publish/subscribe protocol: each part sends
messages to named topics on a server (the broker), and the parts that subscribe to a
topic receive them. A retained message is kept by the broker and handed to anyone who
subscribes later, so a page opened later still gets the latest state.

MQTT topics under `student/CASA0019/fare-fair/`:

| Topic     | From    | Retained | What it carries                         |
| --------- | ------- | :------: | --------------------------------------- |
| `lifts`   | bridge  |   yes    | Lift faults and closure notices         |
| `machine` | machine |   yes    | The venue and result the machine shows  |
| `ticket`  | machine |    no    | One message per printed ticket          |
| `online`  | machine |    –     | Whether the machine is connected        |

The machine connects on TCP 1884 with a login, the bridge on wss (secure WebSocket) 8091
with a login, and the twin on wss 8081 without a login (read only).

`mqtt.cetools.org` is a broker run by UCL CASA (the Centre for Advanced Spatial
Analysis), and publishing to it needs a login from them. To rebuild this elsewhere, use any
MQTT broker with a TCP port and a WebSocket port, and change the broker address in
`src/fare_machine/fare_machine.ino`, `src/bridge/lift_bridge.js`,
`src/twin/src/index.js` and `src/twin/src/utils/arPipeline.js`. The WebSocket port
numbers are set in `utils/mqttManager.js` (in both `src/bridge` and `src/twin/src`).

## Bringing it together

### What you need

| Part                                                  | Qty |
| ----------------------------------------------------- | :-: |
| ESP32-S3 dev board (N16R8: 16 MB flash, 8 MB PSRAM)   |  1  |
| 2.8" ILI9341 SPI TFT screen                           |  1  |
| EC11 rotary encoder (3 pins, no push switch) and knob |  1  |
| Momentary push button (PRINT)                         |  1  |
| Micro servo (needle gauge, 0 to 500 m)                |  1  |
| Passive piezo buzzer (PKM22EPP-40)                    |  1  |
| CSN-A3 thermal printer and paper roll                 |  1  |
| 5 V supply for the servo; 5 to 9 V for the printer    |  –  |
| USB-C cable, jumper wires                             |  –  |

TODO: enclosure materials (filament, fixings).

### Wiring

TODO: wiring diagram (`docs/svg/wiring.svg`).

The pins are set in one place, [`src/fare_machine/pins.h`](src/fare_machine/pins.h):

| Part           | Pin on the part | ESP32-S3 GPIO | Notes                                       |
| -------------- | --------------- | :-----------: | ------------------------------------------- |
| Screen         | DC              |       8       | VCC and LED to 3V3                          |
| Screen         | RESET           |       9       |                                             |
| Screen         | CS              |      10       |                                             |
| Screen         | MOSI            |      11       |                                             |
| Screen         | SCK             |      12       |                                             |
| Screen         | MISO            |      13       |                                             |
| Rotary encoder | A               |       4       | Middle pin to GND, internal pull-up         |
| Rotary encoder | B               |       5       | Internal pull-up                            |
| Rotary encoder | SW              |       6       | Reserved: this encoder has no push switch   |
| PRINT button   | –               |       7       | Other leg to GND, internal pull-up          |
| Buzzer         | Signal          |      15       | Other leg to GND                            |
| Servo          | Signal          |      16       | Power from a separate 5 V supply            |
| Printer        | RX              |   17 (TX)     | Printer TX not connected (it is 5 V logic)  |

The servo runs on 4.8 to 6 V only and the printer on 5 to 9 V, and neither is powered
from the board. All grounds are joined, so the signals share a reference. Avoid GPIO 0,
3, 45 and 46 (boot strapping), 19 and 20 (USB) and 35 to 37 (PSRAM).

### The box

TODO: the enclosure: Fusion model, print settings, dimensions, and the files in
[`docs/enclosure`](docs/enclosure).

|                   Outside                   |                   Inside                   |
| :-----------------------------------------: | :----------------------------------------: |
| TODO: photo of the finished machine | TODO: photo of the wiring inside |

### Putting it together

1. TODO: print and assemble the enclosure.
2. Wire it up as above.
3. Upload `fare_machine` (see [Setting it up](#setting-it-up)).
4. Start the lift bridge on a laptop.
5. TODO: fit the needle and line it up with FAIR at 0 m.

|                        Parts on the bench                         |
| :---------------------------------------------------------------: |
| <img src="docs/images/prototype_bench_2026-12-08.jpg" height="280"> |
|                  Bench prototype, 8 Dec 2026                      |

## The code

The repository has five parts:

| Folder                                 | What it is                                                             |
| -------------------------------------- | ---------------------------------------------------------------------- |
| [`src/fare_machine`](src/fare_machine) | The machine's firmware (Arduino, ESP32-S3)                             |
| [`src/bridge`](src/bridge)             | The lift bridge (Node): TfL lift faults to MQTT                        |
| [`src/twin`](src/twin)                 | The digital twin (Vite + Babylon.js), with its own [README](src/twin/README.md) |
| [`docs`](docs)                         | GitHub Pages: the leaflet page and the built twin                      |
| [`tests`](tests)                       | One test sketch per part                                               |

The main sketch is in `src/fare_machine`, split into tabs:

| File               | Purpose                                                                  |
| ------------------ | ------------------------------------------------------------------------ |
| `fare_machine.ino` | settings, the venue table, `setup()` and `loop()`; works out FAIR or FARE |
| `dial.ino`         | reads the rotary encoder and the PRINT button                            |
| `screen.ino`       | draws the venue, the result and the data status on the TFT               |
| `gauge.ino`        | moves the needle to the extra metres                                     |
| `sound.ino`        | gives every action a sound, so the result does not rely on the screen    |
| `printer.ino`      | prints the ticket and its QR code (raw ESC/POS printer commands, no library) |
| `connections.ino`  | WiFi and MQTT, and keeps the latest lift faults from the bridge          |
| `pins.h`           | every pin in one place                                                   |

### The digital twin

A 3D map of the park that mirrors the machine: both routes from Pudding Mill Lane,
turn-by-turn directions, a What If switch for the park lift, and the machine's live
state over MQTT. Adding `?v=stadium` (or `aquatics`, `orbit`, `velopark`, `copperbox`) to
the twin's address opens it at that venue.

The QR code on a ticket opens the leaflet page with `?v=<venue>`
(`TWIN_URL` in `fare_machine.ino`), which shows that venue's distances.

The AR view (`ar.html`) uses 8th Wall image tracking with Babylon.js, adapted from the
CASA0019 workshop 7 example code [5]: point a phone at the printed panel on the machine
and a small model of the park appears on it.

### Setting it up

You need the Arduino IDE with the Espressif **esp32** board package (version 3.x, from
the Boards Manager), and Node.js for the bridge and the twin (the GitHub Action builds
with Node 22; the bridge needs Node 18 or later for its built-in `fetch`).

**Machine**

1. Open `src/fare_machine/fare_machine.ino` in the Arduino IDE (the other `.ino` files
   open as tabs).
2. Choose the board **ESP32S3 Dev Module**, with USB CDC On Boot **Enabled**,
   PSRAM **OPI PSRAM** and Flash Size **16MB**.
3. Install Adafruit ILI9341, Adafruit GFX, ESP32Servo, PubSubClient and ArduinoJson 7
   from the Library Manager.
4. In `src/fare_machine`, copy `arduino_secrets.example.h` to `arduino_secrets.h` and add
   two WiFi networks (main and backup; the machine swaps between them) and the MQTT
   login. The file is git-ignored.
5. Upload.

**Lift bridge**

1. In `src/bridge`, copy `.env.example` to `.env` and add the MQTT login and a TfL app
   key (free from https://api-portal.tfl.gov.uk). `.env` is git-ignored.
2. In `src/bridge`, run `npm install`, then `npm start`.

| Command           | What it does                                    |
| ----------------- | ----------------------------------------------- |
| `npm start`       | asks TfL every 2 minutes and publishes to MQTT  |
| `npm run once`    | one check, then stops                           |
| `npm run fault`   | pretends the park lift is out                   |
| `npm run station` | pretends the Pudding Mill Lane station lift is out |
| `npm run closure` | publishes a demo closure notice                 |

The bridge must run on a network TfL accepts. TfL blocks requests from the UCL network;
a phone hotspot works.

**Twin**

In `src/twin`: `npm install`, then `npm run dev` for a local page, or `npm run build`
to write the page to `docs/twin`. `npm run fetch-data` rebuilds the route data
(`public/data/routes.json`) from OpenStreetMap and Valhalla. The same distances are
typed by hand into the venue table in `fare_machine.ino`, the script in
`docs/index.html` and the table above, so update those too if the routes change.

A GitHub Action
([`deploy-pages.yml`](.github/workflows/deploy-pages.yml)) builds the twin and
publishes `docs` to GitHub Pages on every push to `main`. In the repository's
Settings > Pages, set the source to **GitHub Actions** once.

## Test scripts

Built up one step at a time, so each part was proven before the next was added
(see [`tests`](tests) and [`tests/README.md`](tests/README.md)):

|  #  | Script                                                    | Proves                                                      |
| :-: | --------------------------------------------------------- | ----------------------------------------------------------- |
|  1  | [`board_v1_hello`](tests/board/board_v1_hello)            | upload and Serial work on the ESP32-S3                      |
|  2  | [`button_v1_read`](tests/button/button_v1_read)           | the button reads pressed / not pressed                      |
|  3  | [`dial_v0_pinfinder`](tests/dial/dial_v0_pinfinder)       | TODO: add this sketch to `tests/dial` (it is not in the repository yet) and say in one line what it proved |
|  4  | [`dial_v1_raw`](tests/dial/dial_v1_raw)                   | raw A and B signals from the rotary encoder                 |
|  5  | [`dial_v2_count`](tests/dial/dial_v2_count)               | clicks are counted with direction, bounce filtered          |
|  6  | [`buzzer_v1_beep`](tests/buzzer/buzzer_v1_beep)           | the buzzer beeps once a second at 1 kHz                     |
|  7  | [`servo_v1_sweep`](tests/servo/servo_v1_sweep)            | the servo steps 0 to 180 degrees                            |
|  8  | [`screen_v1_hello`](tests/screen/screen_v1_hello)         | colour fills and text on the TFT                            |
|  9  | [`printer_v1_text`](tests/printer/printer_v1_text)        | a text ticket prints when PRINT is pressed                  |
| 10  | [`printer_v2_qr`](tests/printer/printer_v2_qr)            | a QR code prints as a bitmap under the text                 |
| 11  | [`combine_v1_venue`](tests/combine/combine_v1_venue)      | the dial picks a venue; screen and needle follow            |
| 12  | [`combine_v2_ticket`](tests/combine/combine_v2_ticket)    | sounds, and a ticket with a QR for that venue               |
| 13  | [`network_v1_mqtt`](tests/network/network_v1_mqtt)        | WiFi joins and a hello round trip works on `mqtt.cetools.org` |

Results:

- **Board power:** the board's 5V pin is not powered from USB (it reads about 2.5 V),
  so the servo runs from a separate 5 V supply with a shared ground.
- TODO: other measured results from the tests (numbers, not impressions).

### User testing

TODO: who tested it, how many people, what they were asked to do, what you observed,
and what you changed as a result.

## Demo

<!-- Demo video: in the GitHub editor, drag the .mp4 onto this line -->

TODO: demo video or GIF of the machine and the twin side by side.

To show a result change without waiting for a real lift fault, hold PRINT for 3 seconds
(DEMO), run `npm run fault` in the bridge, or use the twin's What If switch.

|                             The machine                              |                           The twin                            |
| :------------------------------------------------------------------: | :-----------------------------------------------------------: |
| <img src="docs/images/screen_stadium_live_2026-12-08.jpg" width="100%"> | <img src="docs/images/twin_stadium_2026-12-08.png" width="100%"> |

TODO: results. What did the finished device show, and did it meet the aims?

## Room for Progress

TODO: reflection. What worked, what did not, and what you would do differently.

### Known limitations

- **The park lift is not in TfL's feed.** TfL's data does not include the park lift
  (OpenStreetMap node 7756218340), so only DEMO, `npm run fault` or the twin's What If
  switch flips a result.
- **Closure notices are kept by hand** in `src/bridge/closures.json`.
- **The distances are map data**, not a measured walk, and slopes are not in the data.
- **The bridge needs a network TfL accepts.** TfL blocks requests from the UCL network.
- **The AR view has not been tested on a phone yet.**
- TODO: anything else found in testing.

### Next steps

- TODO.

## References

1. OpenStreetMap contributors. _OpenStreetMap_. https://www.openstreetmap.org
   (data under the ODbL).
2. Valhalla. _Open source routing engine for OpenStreetMap_.
   https://github.com/valhalla/valhalla
3. Transport for London. _Unified API_ (Disruptions/Lifts/v2).
   https://api.tfl.gov.uk
4. vsigno. _Data Device Information template_. CASA0019, UCL CASA (TODO: author's full name).
   https://codepen.io/vsigno/pen/bGJKRYz
5. TODO: CASA0019 (UCL CASA) workshop 7 example code, "Babylon.js image tracking with
   8th Wall": author, year and link.
6. TODO: literature for the Concept and Design sections.

<!-- TODO: check every reference (author, title, year, link) before submitting. -->

## Acknowledgements

- **Group:** TODO: who did what.
- **Base code:** `mqttController.js` and `mqttManager.js` (in `src/twin/src/utils` and
  `src/bridge/utils`), `imageTargets.js` and the AR page are copied or adapted from the
  CASA0019 workshop 7 example code (UCL CASA) [5]. The leaflet page is built on the
  template by vsigno [4]. The machine's WiFi and MQTT code is adapted from Duncan
  Wilson's example sketch for the CASA0014 module (UCL CASA).
- **Map data:** © OpenStreetMap contributors (ODbL) [1].

### Use of generative AI

The CASA0019 module allows AI in an assistive role (UCL Category 2), and its use must be
declared.
Claude (Anthropic) was used to help draft code and documentation.
TODO (RX): say which parts, how the outputs were checked and edited, and add the
other group members' use.
