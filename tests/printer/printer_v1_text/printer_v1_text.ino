// printer_v1_text.ino
// Printer test v1: prints a short FARE / FAIR ticket when PRINT is pressed.
// No printer library: raw ESC/POS commands over a hardware UART, which is
// what the CSN-A3 understands and what worked in our earlier yacht test.
// Wiring: ESP32 GPIO 17 (TX) -> printer RX. Printer TX NOT connected (5 V logic).
//         Printer power from its own supply (5-9 V, 2.5 A limit), its GND
//         joined to an ESP32 GND. PRINT button on GPIO 7 to GND.

#include <Arduino.h>

#define PRINTER_TX   17
#define PRINTER_BAUD 9600
#define PRINT_BTN    7

// Heating: more dots/time = darker but slower and more current
#define HEATING_DOTS     3   // lowered from 7 to cut current peaks; raise once power is stable
#define HEATING_TIME     80
#define HEATING_INTERVAL 40

HardwareSerial printer(1);  // UART1, TX only

//  PRINTER COMMANDS 

void configurePrinter() {
  printer.write((uint8_t)0xFF);            // wake
  printer.flush(); delay(100);
  printer.write((uint8_t)0x1B); printer.write((uint8_t)0x40);   // ESC @ reset
  printer.flush(); delay(200);
  printer.write((uint8_t)0x1B); printer.write((uint8_t)0x37);   // ESC 7 heating
  printer.write((uint8_t)HEATING_DOTS);
  printer.write((uint8_t)HEATING_TIME);
  printer.write((uint8_t)HEATING_INTERVAL);
  printer.flush(); delay(200);
}

void printerAlign(uint8_t a) {     // 0 left, 1 centre, 2 right
  printer.write((uint8_t)0x1B); printer.write((uint8_t)0x61); printer.write(a);
}

void printerBold(bool on) {
  printer.write((uint8_t)0x1B); printer.write((uint8_t)0x45); printer.write((uint8_t)on);
}

void printerTextSize(uint8_t s) {  // 0x00 normal, 0x11 double, 0x22 triple
  printer.write((uint8_t)0x1D); printer.write((uint8_t)0x21); printer.write(s);
}

void printLine(const char *text) {
  printer.println(text);
  printer.flush();
  delay(250);  // let the head keep up, so the supply is not hit all at once
}

//  TICKET 

void printTicket() {
  configurePrinter();
  printerAlign(1);

  printLine("==");
  printerBold(true);
  printerTextSize(0x11);
  printLine("FARE / FAIR");
  printerTextSize(0x00);
  printerBold(false);
  printLine("Queen Elizabeth Olympic Park");
  printLine("==");
  printLine("Stratford -> Aquatics Centre");
  printLine("");

  printerBold(true);
  printerTextSize(0x22);
  printLine("FAIR");
  printerTextSize(0x00);
  printerBold(false);

  printLine("Step-free walk: +0 m today");
  printLine("TEST TICKET");
  printLine("==");
  printLine("");
  printLine("");
  printLine("");
}

//  BUTTON (debounced) 

bool lastPrint = HIGH, stablePrint = HIGH;
unsigned long printTime = 0;

bool printPressed() {
  bool reading = digitalRead(PRINT_BTN);
  if (reading != lastPrint) printTime = millis();
  lastPrint = reading;
  if (millis() - printTime >= 40 && reading != stablePrint) {
    stablePrint = reading;
    return reading == LOW;  // true once per press
  }
  return false;
}

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000);
  pinMode(PRINT_BTN, INPUT_PULLUP);
  printer.begin(PRINTER_BAUD, SERIAL_8N1, -1, PRINTER_TX);  // -1: no RX
  Serial.println("press PRINT");
}

void loop() {
  if (printPressed()) {
    Serial.println("printing");
    printTicket();
    Serial.println("done");
  }
}
