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

## Wiring
- **Board**: USB-C (COM7 on RX's laptop)
- **Button**: GPIO 4 to GND
