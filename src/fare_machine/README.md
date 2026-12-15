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

## Setup

1. Copy `arduino_secrets.example.h` to `arduino_secrets.h` in this folder and fill in two
   WiFi networks (main and backup) and the MQTT login. It is git-ignored.
2. Board package: Espressif esp32, version 3.x (Boards Manager). Board: ESP32S3 Dev
   Module, USB CDC On Boot Enabled, PSRAM OPI, Flash 16MB.
3. Libraries: Adafruit ILI9341, Adafruit GFX, ESP32Servo, PubSubClient, ArduinoJson 7.

Pins and wiring: see [`pins.h`](pins.h) and the wiring table in the
[main README](../../README.md#wiring).

Power: the servo takes 4.8 to 6 V only and the printer 5 to 9 V. Neither runs from the
board's 5V pin; join all grounds to the ESP32's.
