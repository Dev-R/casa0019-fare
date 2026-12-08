// printer_v2_qr.ino
// Printer test v2: prints a short ticket with a scannable QR code.
// The QR is made on the ESP32 with the ESP-IDF qrcode component (built into
// the ESP32 board package, no library to install), drawn into a 1-bit
// bitmap, then sent with the DC2 * bitmap command, 8 rows at a time.
// Wiring: same as printer_v1_text (GPIO 17 -> printer RX, PRINT on GPIO 7).

#include <Arduino.h>
#include "qrcode.h"

#define PRINTER_TX   17
#define PRINTER_BAUD 9600
#define PRINT_BTN    7

#define HEATING_DOTS     3
#define HEATING_TIME     80
#define HEATING_INTERVAL 40
#define BITMAP_DELAY     300   // ms between 8-row chunks; raise if it stalls

const char *QR_URL = "https://dev-r.github.io/casa0019-fare/?v=aquatics";

#define IMG_W 384              // printer width in dots (58 mm paper)
#define BYTES_PER_ROW (IMG_W / 8)
#define SCALE 7                // dots per QR module
#define MAX_H 300

uint8_t bitmap[BYTES_PER_ROW * MAX_H];
int imgH = 0;

HardwareSerial printer(1);

// Printer commands (same as v1)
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
void setDot(int x, int y) {                      // 1 = black, MSB is the leftmost dot
  bitmap[y * BYTES_PER_ROW + x / 8] |= (0x80 >> (x % 8));
}

// Called by esp_qrcode_generate once the code is ready
void drawQr(esp_qrcode_handle_t qr) {
  int n = esp_qrcode_get_size(qr);               // modules per side, e.g. 29
  int px = n * SCALE;
  imgH = min(px, MAX_H);
  int left = (IMG_W - px) / 2;                   // centre it on the paper
  memset(bitmap, 0, sizeof(bitmap));
  for (int my = 0; my < n; my++)
    for (int mx = 0; mx < n; mx++)
      if (esp_qrcode_get_module(qr, mx, my))
        for (int dy = 0; dy < SCALE; dy++)
          for (int dx = 0; dx < SCALE; dx++)
            if (my * SCALE + dy < MAX_H) setDot(left + mx * SCALE + dx, my * SCALE + dy);
  Serial.printf("QR %d x %d modules, %d dots tall\n", n, n, imgH);
}

void makeQr(const char *text) {
  esp_qrcode_config_t cfg = ESP_QRCODE_CONFIG_DEFAULT();
  cfg.display_func = drawQr;
  cfg.max_qrcode_version = 6;                    // up to 41 x 41 modules
  cfg.qrcode_ecc_level = ESP_QRCODE_ECC_MED;     // survives a smudge
  esp_qrcode_generate(&cfg, text);
}

// Print bitmap (DC2 *: the printer's raster bitmap command)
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

void printTicket() {
  configurePrinter();
  printerAlign(1);
  printerBold(true); printerTextSize(0x11); printLine("FARE / FAIR");
  printerTextSize(0x00); printerBold(false);
  printLine("Stratford -> Aquatics Centre");
  printerTextSize(0x22); printLine("FAIR"); printerTextSize(0x00);
  printLine("");
  printBitmap();
  printLine("");
  printLine("Scan for the map and What If");
  printLine("");
  printLine("");
  printLine("");
}

// Button (debounced)
bool lastPrint = HIGH, stablePrint = HIGH;
unsigned long printTime = 0;
bool printPressed() {
  bool r = digitalRead(PRINT_BTN);
  if (r != lastPrint) printTime = millis();
  lastPrint = r;
  if (millis() - printTime >= 40 && r != stablePrint) { stablePrint = r; return r == LOW; }
  return false;
}

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000);
  pinMode(PRINT_BTN, INPUT_PULLUP);
  printer.begin(PRINTER_BAUD, SERIAL_8N1, -1, PRINTER_TX);
  makeQr(QR_URL);                                // build once at start-up
  Serial.println("press PRINT");
}

void loop() {
  if (printPressed()) {
    Serial.println("printing");
    printTicket();
    Serial.println("done");
  }
}
