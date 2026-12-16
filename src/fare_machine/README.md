# FARE / FAIR machine

Firmware for the ticket machine. Open `fare_machine.ino` in the Arduino IDE; the other `.ino` files open as tabs.

| File | Does |
|------|------|
| `fare_machine.ino` | Settings, venue table, main loop |
| `dial.ino` | Rotary encoder and PRINT button |
| `screen.ino` | TFT screen |
| `gauge.ino` | Servo needle |
| `serial_control.ino` | Servo commands from the Serial Monitor (setup) |
| `sound.ino` | Buzzer |
| `printer.ino` | Ticket and QR code |
| `connections.ino` | WiFi and MQTT |
| `pins.h` | Pin map |
| `ar_target.h` | The picture printed on every ticket for the AR view |
| `directions.h` | Step-free walking directions printed on the ticket (generated, see below) |

## Using it

1. Turn the dial to a venue. The screen shows FAIR or FARE with the extra metres and
   minutes, the needle points to the extra minutes, and a sound plays.
2. Press PRINT for a ticket: venue, result, lift data (LIVE, DEMO or OFFLINE), date,
   step-free walking directions (the way round the lift if it is out), a QR code to the
   twin at that venue, and the AR picture.
3. Staff only: hold PRINT for 3 s to switch DEMO on or off. DEMO pretends the park lift
   is out, so the Stadium becomes +473 m (+8 min).

## Setup

1. Copy `arduino_secrets.example.h` to `arduino_secrets.h` in this folder and fill in two
   WiFi networks (main and backup) and the MQTT login. It is git-ignored.
2. Board package: Espressif esp32, version 3.x (Boards Manager). Board: ESP32S3 Dev
   Module, USB CDC On Boot Enabled, PSRAM OPI, Flash 16MB.
3. Libraries: Adafruit ILI9341, Adafruit GFX, ESP32Servo, PubSubClient, ArduinoJson 7.

Pins and wiring: see [`pins.h`](pins.h) and the wiring table in the
[main README](../../README.md#wiring).

## Lining up the needle

The dial face is printed in minutes, 0 to 30+. `gauge.ino` turns extra metres into
minutes (`WALK_M_PER_MIN`, 60) and minutes into an angle through three fixed points:

| Constant | Angle | Face |
|----------|:-----:|------|
| `ANGLE_FAIR` | 13 | 0 min (FAIR) |
| `ANGLE_MID` | 77 | 15 min |
| `ANGLE_FARE` | 150 | 30 min (`MAX_MINUTES`) |

To fit the pointer or check these on a new build, open the Serial Monitor at 115200
(line ending "Newline") and type:

| Command | Does |
|---------|------|
| `help` | List the commands |
| `90` (any 0 to 180) | Hold the needle at that angle |
| `+10`, `-1` | Turn the needle by that many degrees |
| `fair`, `mid`, `fare` | Hold the needle at 0, 15 or 30 minutes |
| `+15 min` | Hold the needle where 15 extra minutes points |
| `gap 473` | Hold the needle where 473 extra metres points |
| `reset` | Hold at 90 degrees, a safe start for fitting the pointer |
| `sweep` | Move slowly from FAIR to FARE and back |
| `pulse 500 2400` | Re-attach the servo with other pulse widths (microseconds) |
| `auto` | Give the needle back to the machine |

Then set the three angles in `gauge.ino` to what lines up with the face.

## Printer

`printer.ino` sends raw ESC/POS. `HEATING_TIME` (180) and `PRINT_DENSITY` (15) make the
print darker; `HEATING_DOTS` stays at 3, because heating more dots at once draws more
current than a 2 A supply gives and the printer resets. Darker still means a better
supply, not higher numbers.

## Directions

`directions.h` is made from the twin's route data, not typed: run `npm run directions`
in `src/twin` after `npm run fetch-data`. Short legs are joined to the next one, so each
line ends with a walk of at least 60 m and no turn is dropped.

## Power

The servo takes 4.8 to 6 V only and the printer 5 to 9 V. Neither runs from the
board's 5V pin; join all grounds to the ESP32's.
