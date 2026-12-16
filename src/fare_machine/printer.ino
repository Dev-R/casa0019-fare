/*
 * printer.ino
 *
 * Purpose:
 * Prints the ticket for the chosen venue on the CSN-A3 thermal printer.
 *
 * Functionality:
 * - Raw ESC/POS commands (the printer's command set) over serial, no library;
 *   the same commands as tests/printer/printer_v2_qr.
 * - The ticket is printed from one View, so it cannot change half way if a
 *   lift message arrives while it prints.
 * - The QR code is made on the ESP32 (ESP-IDF qrcode component) and printed
 *   as a bitmap; it opens TWIN_URL (the twin) at this venue.
 * - Step-free walking directions (directions.h) under the result, so the
 *   ticket still gets a visitor there without a phone; the way round the
 *   lift when that venue's lift is out.
 * - Under the QR, every ticket carries the same picture (ar_target.h): the
 *   twin's AR view tracks it and lays the park model on the ticket.
 *
 * Notes:
 * - HEATING_DOTS stays at 3: higher values draw over 2 A and trip the supply.
 *   Darker print comes from a longer HEATING_TIME and PRINT_DENSITY instead,
 *   which make each line slower but do not raise the peak current.
 * - Printer TX is not connected (5 V logic).
 * - Printing blocks for about 30 s. mqtt.loop() is called between lines to
 *   keep the broker connection alive; its callback only stores data.
 */

#include "ar_target.h"
#include "directions.h"

const int PRINTER_BAUD = 9600;
const uint8_t HEATING_DOTS = 3;
const uint8_t HEATING_TIME = 180;    // x10 us per dot line; longer = darker (was 80)
const uint8_t HEATING_INTERVAL = 40;
const uint8_t PRINT_DENSITY = 15;    // DC2 # density 0 to 31 (darker), break time 2
const int LINE_DELAY_MS = 250;
const int BITMAP_DELAY_MS = 300;  // between 8-row chunks; raise if it stalls

const int PAPER_DOTS = 384;       // 58 mm paper
const int BYTES_PER_ROW = PAPER_DOTS / 8;
const int QR_SCALE = 7;           // dots per QR module
const int QR_MAX_ROWS = 300;

uint8_t qrBitmap[BYTES_PER_ROW * QR_MAX_ROWS];
int qrRows = 0;

void setupPrinter() {
  printer.begin(PRINTER_BAUD, SERIAL_8N1, -1, PIN_PRINTER_TX);
}

void printerCommand(uint8_t a, uint8_t b, uint8_t c) {
  printer.write(a);
  printer.write(b);
  printer.write(c);
}

// Wake, reset, then set the heating (ESC 7 dots time interval) and density
void configurePrinter() {
  printer.write((uint8_t)0xFF);
  printer.flush();
  delay(100);
  printer.write((uint8_t)0x1B);
  printer.write((uint8_t)0x40);
  printer.flush();
  delay(200);
  printerCommand(0x1B, 0x37, HEATING_DOTS);
  printer.write(HEATING_TIME);
  printer.write(HEATING_INTERVAL);
  // DC2 # n: print density in bits 0-4, break time in bits 5-7
  printerCommand(0x12, 0x23, PRINT_DENSITY | (2 << 5));
  printer.flush();
  delay(200);
}

void printerAlignCentre() {
  printerCommand(0x1B, 0x61, 1);
}

void printerBold(bool on) {
  printerCommand(0x1B, 0x45, on ? 1 : 0);
}

// 0x00 normal, 0x11 double, 0x22 triple (width and height)
void printerTextSize(uint8_t size) {
  printerCommand(0x1D, 0x21, size);
}

void printLine(const char* text) {
  printer.println(text);
  printer.flush();
  delay(LINE_DELAY_MS);
  mqtt.loop();
}

// One black dot in the bitmap; the MSB is the leftmost dot
void setDot(int x, int y) {
  qrBitmap[y * BYTES_PER_ROW + x / 8] |= (0x80 >> (x % 8));
}

// Called by esp_qrcode_generate: scale the code up and centre it on the paper
void drawQr(esp_qrcode_handle_t qr) {
  int modules = esp_qrcode_get_size(qr);
  int size = modules * QR_SCALE;
  int left = (PAPER_DOTS - size) / 2;
  qrRows = min(size, QR_MAX_ROWS);
  memset(qrBitmap, 0, sizeof(qrBitmap));

  for (int my = 0; my < modules; my++) {
    for (int mx = 0; mx < modules; mx++) {
      if (!esp_qrcode_get_module(qr, mx, my)) {
        continue;
      }
      for (int dy = 0; dy < QR_SCALE; dy++) {
        int y = my * QR_SCALE + dy;
        if (y >= QR_MAX_ROWS) {
          continue;
        }
        for (int dx = 0; dx < QR_SCALE; dx++) {
          setDot(left + mx * QR_SCALE + dx, y);
        }
      }
    }
  }
}

bool makeQr(const char* text) {
  esp_qrcode_config_t config = ESP_QRCODE_CONFIG_DEFAULT();
  config.display_func = drawQr;
  config.max_qrcode_version = 6;                 // up to 41 x 41 modules: fits 300 rows
  config.qrcode_ecc_level = ESP_QRCODE_ECC_MED;  // survives a smudge
  qrRows = 0;
  return esp_qrcode_generate(&config, text) == ESP_OK && qrRows > 0;
}

// DC2 * rows bytesPerRow data, 8 rows at a time so the printer keeps up
void printQr() {
  for (int y = 0; y < qrRows; y += 8) {
    int rows = min(8, qrRows - y);
    printer.write((uint8_t)0x12);
    printer.write((uint8_t)0x2A);
    printer.write((uint8_t)rows);
    printer.write((uint8_t)BYTES_PER_ROW);
    printer.write(qrBitmap + y * BYTES_PER_ROW, rows * BYTES_PER_ROW);
    printer.flush();
    delay(BITMAP_DELAY_MS);
    mqtt.loop();
  }
}

// The AR picture, 8 rows at a time like the QR
void printArTarget() {
  for (int y = 0; y < AR_TARGET_ROWS; y += 8) {
    int rows = min(8, AR_TARGET_ROWS - y);
    printer.write((uint8_t)0x12);
    printer.write((uint8_t)0x2A);
    printer.write((uint8_t)rows);
    printer.write((uint8_t)BYTES_PER_ROW);
    printer.write(AR_TARGET + y * BYTES_PER_ROW, rows * BYTES_PER_ROW);
    printer.flush();
    delay(BITMAP_DELAY_MS);
    mqtt.loop();
  }
}

// The walking directions for this venue, left-aligned, one printed line each
void printDirections(const View& view) {
  const Venue& v = venues[view.venue];
  const Directions* d = nullptr;
  for (int i = 0; i < DIRECTIONS_COUNT; i++) {
    if (strcmp(DIRECTIONS[i].slug, v.slug) == 0) {
      d = &DIRECTIONS[i];
    }
  }
  if (d == nullptr) {
    return;
  }

  // Lift out for this venue: print the way round it
  const char* text = view.affected ? d->liftOutLines : d->lines;
  char line[40];

  printerCommand(0x1B, 0x61, 0);  // align left
  printerBold(true);
  snprintf(line, sizeof(line), "STEP-FREE WAY, %d m:", view.affected ? d->liftOutMetres : d->metres);
  printLine(line);
  printerBold(false);

  while (*text) {
    const char* end = strchr(text, '\n');
    int length = end ? end - text : strlen(text);
    length = min(length, (int)sizeof(line) - 1);
    memcpy(line, text, length);
    line[length] = '\0';
    printLine(line);
    text += end ? (end - text) + 1 : strlen(text);
  }
  printerAlignCentre();
}

void printTicket(const View& view) {
  const Venue& v = venues[view.venue];
  char line[72];

  snprintf(line, sizeof(line), "%s%s", TWIN_URL, v.slug);
  bool hasQr = makeQr(line);
  Serial.printf("printing %s ticket for %s%s\n", view.fare ? "FARE" : "FAIR", v.name,
                hasQr ? "" : " (QR failed)");

  configurePrinter();
  printerAlignCentre();
  printerBold(true);
  printerTextSize(0x11);
  printLine("FARE / FAIR");
  printerTextSize(0x00);
  printerBold(false);

  printLine("Pudding Mill Lane entrance");
  snprintf(line, sizeof(line), "to %s", v.name);
  printLine(line);
  printerTextSize(0x22);
  printLine(view.fare ? "FARE" : "FAIR");
  printerTextSize(0x00);
  snprintf(line, sizeof(line), "Step-free route: +%d m (+%d min)", view.gap, gapMinutes(view.gap));
  printLine(line);

  if (view.affected) {
    snprintf(line, sizeof(line), "Lift out: %s%s", v.liftName,
             view.status == STATUS_DEMO ? " (demo)" : "");
    printLine(line);
  }
  snprintf(line, sizeof(line), "Lift data: %s", statusName(view.status));
  printLine(line);

  // Date and time, once the clock has been set over WiFi
  struct tm now;
  if (getLocalTime(&now, 0)) {
    strftime(line, sizeof(line), "%d %b %Y %H:%M", &now);
    printLine(line);
  }

  printLine("");
  printDirections(view);

  printLine("");
  if (hasQr) {
    printQr();
    printLine("");
    printLine("Scan for your route in 3D");
  }
  printLine("");
  printLine("Then tap AR view and point");
  printLine("your phone at this picture:");
  printArTarget();
  printLine("");
  printLine("");
  printLine("");
  Serial.println(F("ticket done"));
}
