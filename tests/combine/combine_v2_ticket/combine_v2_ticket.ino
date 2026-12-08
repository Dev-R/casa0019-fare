// combine_v2_ticket.ino
// Combine test v2: v1 plus the PRINT button, the buzzer and the ticket.
// Turn the dial: click sound, screen and needle follow the venue.
// Press PRINT: FAIR or FARE tune, then a ticket for that venue with a QR
// code that opens the leaflet page at that venue (?v=aquatics and so on).
// Wiring: as in tests/README.md. Servo and printer on the 5 V supply,
// supply GND joined to an ESP32 GND.
// Libraries: Adafruit ILI9341, Adafruit GFX Library, ESP32Servo.

#include <Arduino.h>
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>
#include <ESP32Servo.h>
#include "qrcode.h"

// Pins
#define TFT_DC    8
#define TFT_RST   9
#define TFT_CS    10
#define TFT_MOSI  11
#define TFT_SCK   12
#define TFT_MISO  13
#define ENC_A     4
#define ENC_B     5
#define SERVO_PIN 16
#define PRINT_BTN 7
#define BUZZER    15
#define PRINTER_TX 17

// Printer settings (same as printer_v2_qr)
#define PRINTER_BAUD     9600
#define HEATING_DOTS     3
#define HEATING_TIME     80
#define HEATING_INTERVAL 40
#define BITMAP_DELAY     300
#define IMG_W 384
#define BYTES_PER_ROW (IMG_W / 8)
#define SCALE 7
#define MAX_H 300

// Needle range: stay off the servo's end stops
#define ANGLE_FAIR 20     // 0 m extra
#define ANGLE_FARE 160    // MAX_GAP or more
#define MAX_GAP    300    // metres at full scale

// Colours (RGB565)
#define NAVY   0x08A5
#define WHITE  0xFFFF
#define GREY   0xBDF7
#define TEAL   0x0534
#define ORANGE 0xFB45

// Venues and their extra metres for the step-free route (illustrative)
struct Venue { const char *name; const char *slug; int gap; };
const Venue venues[] = {
  {"Aquatics Centre", "aquatics", 0},
  {"Copper Box Arena", "copperbox", 136},
  {"London Stadium", "stadium", 272},
};
const char *TWIN_URL = "https://dev-r.github.io/casa0019-fare/?v=";
const int VENUE_COUNT = sizeof(venues) / sizeof(venues[0]);
int venue = 0;

SPIClass tftSPI(FSPI);
Adafruit_ILI9341 tft(&tftSPI, TFT_DC, TFT_CS, TFT_RST);
Servo needle;
HardwareSerial printer(1);
uint8_t bitmap[BYTES_PER_ROW * MAX_H];
int imgH = 0;

// Rotary encoder: quadrature table, one step per full click
uint8_t previousState;
int accumulator = 0;
const int8_t encoderTable[16] = {0, -1, 1, 0, 1, 0, 0, -1, -1, 0, 0, 1, 0, 1, -1, 0};

int readEncoder() {
  uint8_t state = (digitalRead(ENC_A) << 1) | digitalRead(ENC_B);
  if (state == previousState) return 0;
  int movement = encoderTable[(previousState << 2) | state];
  previousState = state;
  if (movement == 0) { accumulator = 0; return 0; }
  accumulator += movement;
  if (accumulator >= 4)  { accumulator = 0; return 1; }
  if (accumulator <= -4) { accumulator = 0; return -1; }
  return 0;
}

// Map extra metres to a needle angle
int gapToAngle(int gap) {
  gap = constrain(gap, 0, MAX_GAP);
  return map(gap, 0, MAX_GAP, ANGLE_FAIR, ANGLE_FARE);
}

// Redraw the caption for the current venue
void drawVenue() {
  const Venue &v = venues[venue];
  bool fare = v.gap > 0;

  tft.fillScreen(NAVY);
  tft.setTextColor(GREY);
  tft.setTextSize(1);
  tft.setCursor(12, 12);
  tft.print("YOU ARE HERE: STRATFORD");

  tft.setTextColor(WHITE);
  tft.setTextSize(3);
  tft.setCursor(12, 50);
  tft.print(v.name);

  tft.fillRoundRect(12, 110, 296, 70, 8, fare ? ORANGE : TEAL);
  tft.setTextColor(WHITE);
  tft.setTextSize(4);
  tft.setCursor(28, 128);
  tft.print(fare ? "FARE" : "FAIR");
  tft.setTextSize(2);
  tft.setCursor(170, 136);
  tft.print("+");
  tft.print(v.gap);
  tft.print(" m");

  tft.setTextColor(GREY);
  tft.setTextSize(1);
  tft.setCursor(12, 222);
  tft.print("TURN TO CHOOSE A VENUE");
}

// Sounds: a short tick per click, rising notes for FAIR, falling for FARE
// The buzzer gets its own LEDC channel (2, so timer 1). tone() picked the
// channel next to the servo's, which shares its 50 Hz timer, so each beep
// changed the servo's frequency and the needle jumped.
#define BUZZER_CH 2

void beep(int freq, int ms) {
  ledcWriteTone(BUZZER, freq);
  delay(ms);
  ledcWriteTone(BUZZER, 0);
}

void clickSound() { beep(2000, 15); }

void resultSound(bool fare) {
  int fairNotes[] = {660, 880};
  int fareNotes[] = {880, 440};
  int *notes = fare ? fareNotes : fairNotes;
  for (int i = 0; i < 2; i++) { beep(notes[i], 150); delay(30); }
}

// Printer commands (same as printer_v2_qr)
void configurePrinter() {
  printer.write((uint8_t)0xFF); printer.flush(); delay(100);
  printer.write((uint8_t)0x1B); printer.write((uint8_t)0x40); printer.flush(); delay(200);
  printer.write((uint8_t)0x1B); printer.write((uint8_t)0x37);
  printer.write((uint8_t)HEATING_DOTS); printer.write((uint8_t)HEATING_TIME);
  printer.write((uint8_t)HEATING_INTERVAL); printer.flush(); delay(200);
}
void printerAlign(uint8_t a) { printer.write((uint8_t)0x1B); printer.write((uint8_t)0x61); printer.write(a); }
void printerBold(bool on)    { printer.write((uint8_t)0x1B); printer.write((uint8_t)0x45); printer.write((uint8_t)on); }
void printerTextSize(uint8_t s) { printer.write((uint8_t)0x1D); printer.write((uint8_t)0x21); printer.write(s); }
void printLine(const char *t) { printer.println(t); printer.flush(); delay(250); }

// QR to bitmap
void setDot(int x, int y) { bitmap[y * BYTES_PER_ROW + x / 8] |= (0x80 >> (x % 8)); }

void drawQr(esp_qrcode_handle_t qr) {
  int n = esp_qrcode_get_size(qr);
  int px = n * SCALE;
  imgH = min(px, MAX_H);
  int left = (IMG_W - px) / 2;
  memset(bitmap, 0, sizeof(bitmap));
  for (int my = 0; my < n; my++)
    for (int mx = 0; mx < n; mx++)
      if (esp_qrcode_get_module(qr, mx, my))
        for (int dy = 0; dy < SCALE; dy++)
          for (int dx = 0; dx < SCALE; dx++)
            if (my * SCALE + dy < MAX_H) setDot(left + mx * SCALE + dx, my * SCALE + dy);
}

void makeQr(const char *text) {
  esp_qrcode_config_t cfg = ESP_QRCODE_CONFIG_DEFAULT();
  cfg.display_func = drawQr;
  cfg.max_qrcode_version = 6;
  cfg.qrcode_ecc_level = ESP_QRCODE_ECC_MED;
  esp_qrcode_generate(&cfg, text);
}

void printBitmap() {
  for (int y = 0; y < imgH; y += 8) {
    int rows = min(8, imgH - y);
    printer.write((uint8_t)0x12); printer.write((uint8_t)0x2A);
    printer.write((uint8_t)rows); printer.write((uint8_t)BYTES_PER_ROW);
    printer.write(bitmap + y * BYTES_PER_ROW, rows * BYTES_PER_ROW);
    printer.flush();
    delay(BITMAP_DELAY);
  }
}

// Ticket for the current venue; the QR opens TWIN_URL (the leaflet page) at that venue
void printTicket() {
  const Venue &v = venues[venue];
  bool fare = v.gap > 0;
  char line[64];

  snprintf(line, sizeof(line), "%s%s", TWIN_URL, v.slug);
  makeQr(line);

  configurePrinter();
  printerAlign(1);
  printerBold(true); printerTextSize(0x11); printLine("FARE / FAIR");
  printerTextSize(0x00); printerBold(false);
  snprintf(line, sizeof(line), "Stratford -> %s", v.name);
  printLine(line);
  printerTextSize(0x22); printLine(fare ? "FARE" : "FAIR"); printerTextSize(0x00);
  snprintf(line, sizeof(line), "Step-free route: +%d m", v.gap);
  printLine(line);
  printLine("");
  printBitmap();
  printLine("");
  printLine("Scan for the map and What If");
  printLine("");
  printLine("");
  printLine("");
}

// PRINT button (debounced)
bool lastPrint = HIGH, stablePrint = HIGH;
unsigned long printTime = 0;
bool printPressed() {
  bool r = digitalRead(PRINT_BTN);
  if (r != lastPrint) printTime = millis();
  lastPrint = r;
  if (millis() - printTime >= 40 && r != stablePrint) { stablePrint = r; return r == LOW; }
  return false;
}

void showVenue() {
  int angle = gapToAngle(venues[venue].gap);
  needle.write(angle);
  drawVenue();
  Serial.printf("venue %d %s, gap %d m, angle %d\n", venue, venues[venue].name, venues[venue].gap, angle);
}

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000);

  pinMode(PRINT_BTN, INPUT_PULLUP);
  pinMode(ENC_A, INPUT_PULLUP);
  pinMode(ENC_B, INPUT_PULLUP);
  previousState = (digitalRead(ENC_A) << 1) | digitalRead(ENC_B);

  tftSPI.begin(TFT_SCK, TFT_MISO, TFT_MOSI, TFT_CS);
  tft.begin(4000000);
  tft.setRotation(1);
  tft.setTextWrap(false);

  needle.setPeriodHertz(50);
  needle.attach(SERVO_PIN, 500, 2400);
  ledcAttachChannel(BUZZER, 2000, 10, BUZZER_CH);
  ledcWriteTone(BUZZER, 0);

  printer.begin(PRINTER_BAUD, SERIAL_8N1, -1, PRINTER_TX);

  showVenue();
  Serial.println("turn the dial, press PRINT");
}

void loop() {
  int movement = readEncoder();
  if (movement != 0) {
    // Wrap round, so turning past the last venue returns to the first
    venue = (venue + movement + VENUE_COUNT) % VENUE_COUNT;
    clickSound();
    showVenue();
  }

  if (printPressed()) {
    bool fare = venues[venue].gap > 0;
    Serial.printf("printing %s ticket for %s\n", fare ? "FARE" : "FAIR", venues[venue].name);
    resultSound(fare);
    printTicket();
    Serial.println("done");
  }
}
