# FARE / FAIR machine

Firmware for the ticket machine. Open `fare_machine.ino` in the Arduino IDE; the other `.ino` files open as tabs.

| File | Does |
|------|------|
| `fare_machine.ino` | Settings, venue table, main loop |
| `dial.ino` | Rotary encoder and PRINT button |
| `screen.ino` | TFT screen |
| `gauge.ino` | Servo needle |
| `sound.ino` | Buzzer |
| `printer.ino` | Ticket and QR code |
| `connections.ino` | WiFi and MQTT |
| `pins.h` | Pin map |

## Setup

1. Copy `arduino_secrets.example.h` to `arduino_secrets.h` and fill it in (git-ignored).
2. Board: ESP32S3 Dev Module, USB CDC On Boot Enabled, PSRAM OPI, Flash 16MB.
3. Libraries: Adafruit ILI9341, Adafruit GFX, ESP32Servo, PubSubClient, ArduinoJson 7.

Servo 4.8 to 6 V only. Printer 5 to 9 V. Shared ground.
