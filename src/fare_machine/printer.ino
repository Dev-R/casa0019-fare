/*
 * printer.ino
 *
 * Purpose:
 * Prints the ticket for the chosen venue on the CSN-A3 thermal printer.
 *
 * Functionality:
 * - Raw ESC/POS commands over serial (no library), as in printer_v2_qr.
 * - The QR code is made on the ESP32 (ESP-IDF qrcode component) and printed
 *   as a bitmap; it opens the twin at this venue.
 *
 * Notes:
 * HEATING_DOTS is kept at 3: higher values draw over 2 A and trip the supply.
 * Printer TX is not connected (5 V logic).
 */

#define PRINTER_BAUD 9600
#define HEATING_DOTS 3
#define HEATING_TIME 80
#define HEATING_INTERVAL 40
#define BITMAP_DELAY 300
#define IMG_W 384
#define BYTES_PER_ROW (IMG_W / 8)
#define QR_SCALE 7
#define MAX_H 300

uint8_t bitmap[BYTES_PER_ROW * MAX_H];
int imgH = 0;

void setupPrinter() {
  printer.begin(PRINTER_BAUD, SERIAL_8N1, -1, PIN_PRINTER_TX);
}

void configurePrinter() {
  printer.write((uint8_t)0xFF);
  printer.flush();
  delay(100);
  printer.write((uint8_t)0x1B);
  printer.write((uint8_t)0x40);
  printer.flush();
  delay(200);
  printer.write((uint8_t)0x1B);
  printer.write((uint8_t)0x37);
  printer.write((uint8_t)HEATING_DOTS);
  printer.write((uint8_t)HEATING_TIME);
  printer.write((uint8_t)HEATING_INTERVAL);
  printer.flush();
  delay(200);
}

void printerAlign(uint8_t a) {
  printer.write((uint8_t)0x1B);
  printer.write((uint8_t)0x61);
  printer.write(a);
}

void printerBold(bool on) {
  printer.write((uint8_t)0x1B);
  printer.write((uint8_t)0x45);
  printer.write((uint8_t)on);
}

void printerTextSize(uint8_t s) {
  printer.write((uint8_t)0x1D);
  printer.write((uint8_t)0x21);
  printer.write(s);
}

void printLine(const char* t) {
  printer.println(t);
  printer.flush();
  delay(250);
  mqtt.loop();  // keep the broker connection alive during a long print
}

// QR to bitmap: 1 = black, MSB is the leftmost dot
void setDot(int x, int y) {
  bitmap[y * BYTES_PER_ROW + x / 8] |= (0x80 >> (x % 8));
}

void drawQr(esp_qrcode_handle_t qr) {
  int n = esp_qrcode_get_size(qr);
  int px = n * QR_SCALE;
  imgH = min(px, MAX_H);
  int left = (IMG_W - px) / 2;
  memset(bitmap, 0, sizeof(bitmap));
  for (int my = 0; my < n; my++)
    for (int mx = 0; mx < n; mx++)
      if (esp_qrcode_get_module(qr, mx, my))
        for (int dy = 0; dy < QR_SCALE; dy++)
          for (int dx = 0; dx < QR_SCALE; dx++)
            if (my * QR_SCALE + dy < MAX_H) setDot(left + mx * QR_SCALE + dx, my * QR_SCALE + dy);
}

void makeQr(const char* text) {
  esp_qrcode_config_t cfg = ESP_QRCODE_CONFIG_DEFAULT();
  cfg.display_func = drawQr;
  cfg.max_qrcode_version = 6;
  cfg.qrcode_ecc_level = ESP_QRCODE_ECC_MED;
  esp_qrcode_generate(&cfg, text);
}

void printBitmap() {
  for (int y = 0; y < imgH; y += 8) {
    int rows = min(8, imgH - y);
    printer.write((uint8_t)0x12);
    printer.write((uint8_t)0x2A);
    printer.write((uint8_t)rows);
    printer.write((uint8_t)BYTES_PER_ROW);
    printer.write(bitmap + y * BYTES_PER_ROW, rows * BYTES_PER_ROW);
    printer.flush();
    delay(BITMAP_DELAY);
  }
}

void printTicket() {
  const Venue& v = venues[venue];
  bool fare = isFare();
  char line[72];

  snprintf(line, sizeof(line), "%s%s", TWIN_URL, v.slug);
  makeQr(line);

  configurePrinter();
  printerAlign(1);
  printerBold(true);
  printerTextSize(0x11);
  printLine("FARE / FAIR");
  printerTextSize(0x00);
  printerBold(false);
  snprintf(line, sizeof(line), "Stratford -> %s", v.name);
  printLine(line);
  printerTextSize(0x22);
  printLine(fare ? "FARE" : "FAIR");
  printerTextSize(0x00);
  snprintf(line, sizeof(line), "Step-free route: +%d m", currentGap());
  printLine(line);
  if (routeAffected()) {
    printLine(demoMode ? "Lift out: Stratford (demo)" : "Lift out on the usual route");
  }
  snprintf(line, sizeof(line), "Lift data: %s", statusName(liftStatus()));
  printLine(line);
  printLine("");
  printBitmap();
  printLine("");
  printLine("Scan for the map and What If");
  printLine("");
  printLine("");
  printLine("");
}
