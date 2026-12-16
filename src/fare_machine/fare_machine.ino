/*
 * fare_machine.ino
 *
 * Purpose:
 * Main program for the FARE / FAIR ticket machine, which stands at the
 * Pudding Mill Lane entrance of Queen Elizabeth Olympic Park. It compares the
 * step-free route with the shortest route to a park venue, and shows
 * the extra distance on a needle gauge, a screen, sounds and a printed ticket.
 *
 * Functionality:
 * - Holds the settings, the venue table and the shared state for all tabs.
 * - Each loop it works out one "view" (venue, extra metres, FAIR or FARE,
 *   data status) and only updates the outputs when that view changes.
 * - Lift faults arrive over MQTT from the bridge; a fault on a lift that a
 *   venue's step-free route needs switches it to the backup route.
 * - Publishes the view, so the digital twin shows the same thing.
 *
 * Project Structure:
 * - dial.ino         Rotary encoder (interrupts) and the PRINT button.
 * - screen.ino       Draws the TFT screen, only the parts that changed.
 * - gauge.ino        Moves the needle servo.
 * - serial_control.ino  Servo commands from the Serial Monitor, for setup.
 * - sound.ino        Clicks and FAIR / FARE tones on the buzzer.
 * - printer.ino      Prints the ticket with a QR code to the twin.
 * - connections.ino  WiFi, MQTT, lift messages and publishing to the twin.
 *
 * User Flow:
 * 0. At power-on the screen says YOU ARE HERE (Pudding Mill Lane) and asks
 *    the visitor to turn the dial; no venue is chosen yet.
 * 1. User turns the dial to choose a venue; the screen and needle follow.
 * 2. The machine shows FAIR (no extra distance) or FARE (+N m step free).
 * 3. User presses PRINT: a tune plays and a ticket prints with a QR code
 *    that opens the twin at that venue.
 * 4. If a lift on the route breaks, the result flips live, with a tune.
 *    A lift fault at Pudding Mill Lane DLR or a park closure notice is
 *    shown in words under the result (the distance does not change).
 * 5. Staff only: holding PRINT for 3 s toggles DEMO (a fake fault on the
 *    park lift near the London Stadium).
 *
 * Notes:
 * - Secrets: copy arduino_secrets.example.h to arduino_secrets.h (git-ignored).
 * - Libraries: Adafruit ILI9341, Adafruit GFX Library, ESP32Servo,
 *   PubSubClient (Nick O'Leary), ArduinoJson (Benoit Blanchon, v7).
 * - Board: ESP32S3 Dev Module (board package 3.x), USB CDC On Boot Enabled,
 *   PSRAM OPI, Flash 16MB.
 * - The servo (4.8 to 6 V) and the printer (5 to 9 V) have their own supply,
 *   not the board's 5V pin; all grounds are joined to the ESP32's.
 * - Route distances come from OpenStreetMap (see the venue table).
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
const char* TOPIC_MACHINE = "student/CASA0019/fare-fair/machine";  // to the twin, retained
const char* TOPIC_TICKET = "student/CASA0019/fare-fair/ticket";    // to the twin, one per print
const char* TOPIC_ONLINE = "student/CASA0019/fare-fair/online";    // "1", or "0" if we drop off
const char* TWIN_URL = "https://dev-r.github.io/casa0019-fare/twin/?v=";  // ticket QR: the twin, + venue slug
const char* UK_TIME = "GMT0BST,M3.5.0/1,M10.5.0";

// The bridge publishes every 2 minutes on a laptop, or every 15 minutes from
// the GitHub Action; after 3 hours with no news we say OFFLINE
const unsigned long STALE_MS = 3UL * 60UL * 60UL * 1000UL;

// A venue and the step-free route to it from Pudding Mill Lane
struct Venue {
  const char* name;
  const char* slug;      // used in the QR link and MQTT messages
  int gap;               // extra metres on the step-free route, lifts working
  const char* lift;      // id of the lift the route needs ("" = none), as the bridge sends it
  const char* liftName;  // that station's name, for the screen and ticket
  int faultGap;          // extra metres on the backup route if that lift is out
};

// Distances: OpenStreetMap routed with Valhalla (8 Dec 2026), pedestrian
// shortest against wheelchair shortest, from Pudding Mill Lane DLR to each
// venue's mapped main entrance (Stadium and Orbit: the building's centre).
// Backup gaps route round the park lift (OSM node 7756218340). Map data, not
// a measured walk; slopes are not in the data. The same numbers are in
// src/twin/public/data/routes.json and docs/index.html: keep them in step.
const Venue venues[] = {
  { "Aquatics Centre", "aquatics", 179, "osm:7756218340", "near Stadium", 215 },
  { "London Stadium", "stadium", 43, "osm:7756218340", "near Stadium", 473 },
  { "The Orbit", "orbit", 88, "", "", 88 },
  { "VeloPark", "velopark", 34, "", "", 34 },
  { "Copper Box Arena", "copperbox", 0, "", "", 0 },
};
const int VENUE_COUNT = sizeof(venues) / sizeof(venues[0]);

// The lift that DEMO pretends is broken
const char* DEMO_LIFT = "osm:7756218340";

// Where the lift information comes from right now
enum LiftStatus { STATUS_OFFLINE, STATUS_LIVE, STATUS_DEMO };

// Warnings that do not change the distance but the visitor should know
const int ALERT_NONE = 0;
const int ALERT_STATION = 1;  // the lift at Pudding Mill Lane DLR is out
const int ALERT_CLOSURE = 2;  // a park closure notice is active

// Everything the visitor can see or hear, worked out in one place
struct View {
  int venue;         // index into venues[], or NO_VENUE on the start screen
  int gap;           // extra metres shown
  bool fare;         // true = FARE, false = FAIR
  bool affected;     // a lift fault changed this route
  LiftStatus status;
  int alert;         // ALERT_NONE, ALERT_STATION or ALERT_CLOSURE
  int noteSum;       // changes when the closure notice text changes
};

// PRINT button results
const int PRESS_NONE = 0;
const int PRESS_SHORT = 1;  // released before the hold time: print
const int PRESS_LONG = 2;   // held: toggle DEMO

// Shared objects
SPIClass tftSPI(FSPI);
Adafruit_ILI9341 tft(&tftSPI, PIN_TFT_DC, PIN_TFT_CS, PIN_TFT_RST);
Servo needle;
HardwareSerial printer(1);
WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);

// Venue values that are not a row of the table
const int NO_VENUE = -1;   // start screen: nothing chosen yet
const int NOT_DRAWN = -2;  // only for "shown": the outputs show nothing yet

// Shared state
int venue = NO_VENUE;    // chosen venue
bool demoMode = false;   // fake fault on the park lift
View shown = { NOT_DRAWN, 0, false, false, STATUS_OFFLINE, ALERT_NONE, 0 };  // what the outputs show now
String clientId;

void setup() {
  Serial.begin(115200);
#if ARDUINO_USB_CDC_ON_BOOT
  // On a power bank nobody reads Serial: never let a print stall the machine
  Serial.setTxTimeoutMs(0);
#endif

  setupDial();
  setupScreen();
  setupGauge();
  setupSound();
  setupPrinter();
  setupConnections();

  Serial.println(F("You are here: Pudding Mill Lane. Turn the dial."));
  Serial.println(F("Type help in the Serial Monitor for servo commands."));
}

void loop() {
  updateConnections();
  checkSerialCommands();

  // Inputs
  bool userAction = false;
  int steps = takeEncoderSteps();
  if (steps != 0) {
    if (venue == NO_VENUE) {
      // Leaving the start screen: one way begins at the first venue, the other at the last
      venue = steps > 0 ? -1 : 0;
    }
    // Wrap round, so turning past the last venue returns to the first
    venue = ((venue + steps) % VENUE_COUNT + VENUE_COUNT) % VENUE_COUNT;
    clickSound();
    userAction = true;
  }

  int press = readPrintButton();
  if (press == PRESS_LONG) {
    demoMode = !demoMode;
    modeSound(demoMode);
    userAction = true;
  }

  // Outputs: only touched when what they should show has changed
  View now = currentView();
  if (!sameView(now, shown)) {
    // A flip the visitor did not cause (a live fault) gets its own tune
    if (!userAction && shown.venue >= 0 && now.venue >= 0 && now.fare != shown.fare) {
      resultSound(now.fare);
    }
    moveNeedle(now.gap);
    drawView(now, shown);
    publishMachine(now);
    if (now.venue == NO_VENUE) {
      Serial.printf("Start screen, %s\n", statusName(now.status));
    } else {
      Serial.printf("%s: %s +%d m, %s\n", venues[now.venue].name, now.fare ? "FARE" : "FAIR",
                    now.gap, statusName(now.status));
    }
    shown = now;
  }

  if (press == PRESS_SHORT && now.venue == NO_VENUE) {
    // Nothing to print yet
    errorSound();
    Serial.println(F("Choose a venue first"));
  } else if (press == PRESS_SHORT) {
    resultSound(now.fare);
    publishTicket(now);
    printTicket(now);
    takeEncoderSteps();  // ignore any turning while the ticket printed
  }
}

// Is this lift out, by DEMO or by fresh live data?
bool liftIsOut(const char* lift) {
  if (lift[0] == '\0') {
    return false;
  }
  if (demoMode && strcmp(lift, DEMO_LIFT) == 0) {
    return true;
  }
  return liftDataFresh() && liftReportedOut(lift);
}

// Work out what the machine should show right now
View currentView() {
  View view;
  view.venue = venue;
  view.status = demoMode ? STATUS_DEMO : (liftDataFresh() ? STATUS_LIVE : STATUS_OFFLINE);
  view.alert = currentAlert();
  view.noteSum = view.alert == ALERT_CLOSURE ? closureNoteSum() : 0;
  if (venue == NO_VENUE) {
    // Start screen: no route, needle at rest
    view.gap = 0;
    view.fare = false;
    view.affected = false;
    return view;
  }
  const Venue& v = venues[venue];
  view.affected = liftIsOut(v.lift);
  view.gap = view.affected ? v.faultGap : v.gap;
  view.fare = view.gap > 0;
  return view;
}

bool sameView(const View& a, const View& b) {
  return a.venue == b.venue && a.gap == b.gap && a.fare == b.fare
         && a.affected == b.affected && a.status == b.status
         && a.alert == b.alert && a.noteSum == b.noteSum;
}

const char* statusName(LiftStatus status) {
  if (status == STATUS_LIVE) return "LIVE";
  if (status == STATUS_DEMO) return "DEMO";
  return "OFFLINE";
}
