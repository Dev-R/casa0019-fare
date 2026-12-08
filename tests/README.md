# Tests

Small Arduino sketches that test one part of the FARE / FAIR machine at a time, so each
part was proven before it was added to the main firmware (`src/fare_machine`). Open each
`.ino` in the Arduino IDE and upload it on its own.

To test the whole system end to end, follow [TEST_FLOW.md](TEST_FLOW.md).

Board: ESP32-S3 (N16R8). Arduino IDE settings: ESP32S3 Dev Module, USB CDC On Boot Enabled, PSRAM OPI PSRAM, Flash Size 16MB.

## Board Tests
| Test | Purpose |
|------|---------|
| `board_v1_hello` | Proves upload and Serial work on the ESP32-S3 |

## Button Tests
| Test | Purpose |
|------|---------|
| `button_v1_read` | Basic button read (1=pressed, 0=not) |

## Dial Tests
| Test | Purpose |
|------|---------|
| `dial_v1_raw` | Raw A and B signals from the rotary encoder |
| `dial_v2_count` | Counts clicks with direction, filters bounce |

## Buzzer Tests
| Test | Purpose |
|------|---------|
| `buzzer_v1_beep` | Beeps once a second at 1 kHz |

## Servo Tests
| Test | Purpose |
|------|---------|
| `servo_v1_sweep` | Steps 0-180 degrees in 30-degree steps |

## Screen Tests
| Test | Purpose |
|------|---------|
| `screen_v1_hello` | Colour fills and text on the 2.8" ILI9341 TFT |

## Printer Tests
| Test | Purpose |
|------|---------|
| `printer_v1_text` | Prints a short text ticket when PRINT is pressed (raw ESC/POS, no library) |
| `printer_v2_qr` | Prints a QR code as a bitmap under the ticket text |

## Combine Tests
| Test | Purpose |
|------|---------|
| `combine_v1_venue` | Dial picks a venue; screen names it; needle moves to its gap |
| `combine_v2_ticket` | v1 plus click and FAIR/FARE tones, and PRINT gives a ticket with a QR for that venue |

## Network Tests
| Test | Purpose |
|------|---------|
| `network_v1_mqtt` | Joins WiFi (backup network if the first fails), connects to mqtt.cetools.org:1884 and checks a hello round trip. Needs its own `arduino_secrets.h` (copy `arduino_secrets.example.h` in that folder) |

## Wiring
- **Board**: USB-C to the computer (pick its port in the Arduino IDE)
- **Button**: GPIO 7 to GND
- **Rotary encoder (EC11, 3 pins)**: A to GPIO 4, middle (C) to GND, B to GPIO 5
- **Buzzer**: signal to GPIO 15, GND to GND (passive piezo, PKM22EPP-40)
- **Servo**: signal to GPIO 16, red to bench supply +5 V, black to supply - AND an ESP32 GND (needs the ESP32Servo library)
- **Screen (2.8" ILI9341, SPI)**: VCC and LED to 3V3, GND to GND, DC 8, RESET 9, CS 10, MOSI 11, SCK 12, MISO 13
- **Printer**: ESP32 GPIO 17 (TX) to printer RX; printer TX left unconnected (5 V logic)

## Power note
This board's 5V pin is not powered from USB (it reads about 2.5 V because the IN-OUT pad is not bridged). The servo therefore runs from a separate 5 V supply, with its ground joined to the ESP32's GND so the signal has a shared reference.
