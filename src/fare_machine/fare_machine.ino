/*
 * fare_machine.ino
 *
 * Purpose:
 * Main program for the FARE / FAIR ticket machine. It compares the step-free
 * route with the shortest route from Stratford to a park venue, and shows
 * the extra distance on a needle gauge, a screen, sounds and a printed ticket.
 *
 * Functionality:
 * - Initialises the screen, gauge servo, buzzer, printer, WiFi and MQTT.
 * - Listens for live TfL lift faults on MQTT; a fault on a lift that a
 *   venue's step-free route needs switches it to the backup route (FARE).
 * - Publishes the machine's state, so the digital twin shows the same thing.
 * - Stores the shared variables and settings used across all tabs.
 *
 * Project Structure:
 * - venues.ino       Venue table, lift dependencies, FAIR / FARE result.
 * - dial.ino         Reads the rotary encoder and the PRINT button.
 * - screen.ino       Draws the TFT screen.
 * - gauge.ino        Moves the needle servo.
 * - sound.ino        Clicks and FAIR / FARE tones on the buzzer.
 * - printer.ino      Prints the ticket with a QR code to the twin.
 * - connections.ino  WiFi, MQTT, lift messages and state publishing.
 *
 * User Flow:
 * 1. User turns the dial to choose a venue; the screen and needle follow.
 * 2. The machine shows FAIR (no extra distance) or FARE (+N m step free).
 * 3. User presses PRINT: a tune plays and a ticket prints with a QR code
 *    that opens the twin at that venue.
 * 4. If a lift on the route breaks, the result flips live.
 * 5. Holding PRINT for 1 s toggles DEMO: a fake Stratford lift fault.
 *
 * Notes:
 * - Secrets: copy arduino_secrets.example.h to arduino_secrets.h (git-ignored).
 * - Libraries: Adafruit ILI9341, Adafruit GFX Library, ESP32Servo,
 *   PubSubClient (Nick O'Leary), ArduinoJson (Benoit Blanchon, v7).
 * - Board: ESP32S3 Dev Module, USB CDC On Boot Enabled, PSRAM OPI, Flash 16MB.
 * - Servo and printer run from the 5 V rail, ground shared with the ESP32.
 * - Route distances are illustrative until the site walk and route table.
 */

#include <SPI.h>
#include <WiFi.h>
#include <time.h>
#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>
#include <ESP32Servo.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include "qrcode.h"
#include "pins.h"
#include "arduino_secrets.h"

// Network settings
const char* MQTT_SERVER = "mqtt.cetools.org";
const int MQTT_PORT = 1884;
const char* TOPIC_LIFTS = "student/CASA0019/fare-fair/lifts";      // from the bridge
const char* TOPIC_MACHINE = "student/CASA0019/fare-fair/machine";  // to the twin
const char* TOPIC_TICKET = "student/CASA0019/fare-fair/ticket";    // to the twin
const char* TWIN_URL = "https://dev-r.github.io/casa0019-fare/?v=";
const unsigned long STALE_MS = 10UL * 60UL * 1000UL;  // no lift news for 10 min = OFFLINE
const char* DEMO_STATION = "HUBSRA";                  // Stratford

// A venue and the step-free route to it from Stratford
struct Venue {
  const char* name;
  const char* slug;      // used in the QR link and MQTT messages
  int gap;               // extra metres on the step-free route, lifts working
  const char* lift;      // TfL station id whose lift the route needs ("" = none)
  int faultGap;          // extra metres on the backup route if that lift is out
};

// Live status of the lift data
enum LiftStatus { STATUS_OFFLINE, STATUS_LIVE, STATUS_DEMO };

// PRINT button results (see dial.ino)
#define PRESS_NONE 0
#define PRESS_SHORT 1
#define PRESS_LONG 2

// Venue table, defined in venues.ino
extern const Venue venues[];

// Shared objects
SPIClass tftSPI(FSPI);
Adafruit_ILI9341 tft(&tftSPI, PIN_TFT_DC, PIN_TFT_CS, PIN_TFT_RST);
Servo needle;
HardwareSerial printer(1);
WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);

// Shared state
int venue = 0;                       // index into venues[]
char liftsOut[96] = "";              // station ids with a lift down, comma separated
char liftMessage[104] = "";          // first TfL message, for the screen and ticket
unsigned long lastLiftMs = 0;        // when the last lift message arrived (0 = never)
bool liftDataError = false;          // the bridge could not reach TfL
bool demoMode = false;               // fake Stratford fault, toggled by holding PRINT
String clientId;

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000) {
  }

  setupDial();
  setupScreen();
  setupGauge();
  setupSound();
  setupPrinter();
  setupConnections();

  showVenue();
  Serial.println(F("FARE / FAIR ready: turn the dial, press PRINT, hold PRINT for DEMO"));
}

void loop() {
  updateConnections();

  int movement = readEncoder();
  if (movement != 0) {
    // Wrap round, so turning past the last venue returns to the first
    venue = (venue + movement + venueCount()) % venueCount();
    clickSound();
    showVenue();
  }

  int press = readPrintButton();
  if (press == PRESS_SHORT) {
    bool fare = isFare();
    Serial.printf("printing %s ticket for %s\n", fare ? "FARE" : "FAIR", venues[venue].name);
    resultSound(fare);
    publishTicket();
    printTicket();
    Serial.println(F("done"));
  } else if (press == PRESS_LONG) {
    demoMode = !demoMode;
    Serial.printf("demo %s\n", demoMode ? "on" : "off");
    modeSound(demoMode);
    showVenue();
  }

  // Redraw if the lift data went stale since the last screen update
  static LiftStatus shownStatus = STATUS_OFFLINE;
  if (liftStatus() != shownStatus) {
    shownStatus = liftStatus();
    showVenue();
  }
}

// Update every output for the current venue and tell the twin
void showVenue() {
  int gap = currentGap();
  moveNeedle(gap);
  drawVenue();
  publishMachine();
  Serial.printf("venue %s, gap %d m, %s, status %s\n", venues[venue].name, gap,
                isFare() ? "FARE" : "FAIR", statusName(liftStatus()));
}
