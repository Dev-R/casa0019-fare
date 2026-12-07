# Tests

Incremental test sketches for the FARE / FAIR machine. Each builds on the previous.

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

## Wiring
- **Board**: USB-C (COM7 on RX's laptop)
- **Button**: GPIO 7 to GND
- **Rotary encoder (EC11, 3 pins)**: A to GPIO 4, middle (C) to GND, B to GPIO 5
- **Buzzer**: signal to GPIO 15, GND to GND (module VCC to 3V3)
