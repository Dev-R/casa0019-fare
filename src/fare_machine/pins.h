// pins.h
// One place for every pin on the FARE / FAIR machine (ESP32-S3 N16R8).
// Avoid: 0, 3, 45, 46 (boot strapping), 19, 20 (USB), 35-37 (PSRAM).

#pragma once

// Screen: 2.8" ILI9341 TFT on SPI. VCC and LED to 3V3.
#define PIN_TFT_DC    8
#define PIN_TFT_RST   9
#define PIN_TFT_CS    10
#define PIN_TFT_MOSI  11
#define PIN_TFT_SCK   12
#define PIN_TFT_MISO  13

// Rotary encoder (EC11, 3 pins): middle pin to GND, INPUT_PULLUP on A and B.
#define PIN_ENC_A     4
#define PIN_ENC_B     5
#define PIN_ENC_SW    6   // reserved: this encoder has no push switch

// Print button: to GND, INPUT_PULLUP.
#define PIN_BUTTON    7

// Buzzer: passive piezo (PKM22EPP-40) to GND.
#define PIN_BUZZER    15

// Thermal printer (CSN-A3, TTL serial): ESP32 TX -> printer RX.
// Printer TX is not connected, because it is 5 V logic.
#define PIN_PRINTER_TX 17

// Gauge servo: power from a separate 5 V supply (the board's 5V pin is not
// powered from USB), ground shared with the ESP32.
#define PIN_SERVO     16  // as soldered on the built machine
