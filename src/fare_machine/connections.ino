/*
 * connections.ino
 *
 * Purpose:
 * Handles WiFi and MQTT for the FARE / FAIR machine, and keeps the latest
 * lift faults from the bridge.
 *
 * Functionality:
 * - Joins SECRET_SSID; if that fails for 15 s it tries SECRET_SSID1 (backup),
 *   then swaps back, and so on.
 * - Connects to the MQTT broker (MQTT_SERVER, TCP with a login) and
 *   subscribes to the lift topic. A failed
 *   attempt waits longer before the next one (5 s up to 60 s), because each
 *   attempt can hold the loop for a few seconds.
 * - The message callback only stores what arrived. The main loop notices the
 *   change and updates the outputs, so nothing is drawn, played or published
 *   from inside the callback (it can run in the middle of a ticket).
 * - Publishes the view (retained) and each ticket for the twin, and a
 *   last-will "0" on the online topic so the twin knows if the machine drops.
 *
 * Notes:
 * WiFi and MQTT pattern adapted from Duncan Wilson's example sketch for the
 * CASA0014 module (UCL CASA), ported to the ESP32's WiFi.h.
 * Lift message from the bridge (src/bridge/lift_bridge.js), for example:
 * {"t":1796740330,"src":"tfl","out":["osm:7756218340"],"n":1,"all":24,
 *  "stn":0,"note":"","msg":"..."}
 * "stn" is 1 when the lift at Pudding Mill Lane DLR is out; "note" is a park
 * closure notice of up to 48 characters ("" = none).
 */

const unsigned long WIFI_RETRY_MS = 15000;
const unsigned long MQTT_RETRY_MIN_MS = 5000;
const unsigned long MQTT_RETRY_MAX_MS = 60000;

// Latest lift data
const int MAX_LIFTS_OUT = 4;  // the bridge sends at most 4 station ids
char liftsOut[MAX_LIFTS_OUT][16];
int liftsOutCount = 0;
unsigned long lastLiftMs = 0;  // when the last message arrived (0 = never)
bool liftDataBad = true;       // the bridge had an error, or the message was old
bool stationLiftOut = false;   // the lift at Pudding Mill Lane DLR is out
char closureNote[49] = "";     // park closure notice, "" = none

unsigned long lastWifiTry = 0, lastMqttTry = 0;
unsigned long mqttRetryMs = MQTT_RETRY_MIN_MS;
bool useBackupWifi = false;
bool wifiWasUp = false;

void setupConnections() {
  // Unique id per board. Read the factory MAC from eFuse:
  // WiFi.macAddress() returns zeros until WiFi has started on the ESP32.
  uint64_t mac = ESP.getEfuseMac();
  char macText[13];
  snprintf(macText, sizeof(macText), "%04X%08X", (uint16_t)(mac >> 32), (uint32_t)mac);
  clientId = "FareFair_" + String(macText);

  mqtt.setServer(MQTT_SERVER, MQTT_PORT);
  mqtt.setCallback(onLiftMessage);
  mqtt.setBufferSize(512);
  mqtt.setKeepAlive(60);     // a ticket blocks for about 15 s
  mqtt.setSocketTimeout(3);  // a failed connect holds the loop for 3 s at most

  WiFi.mode(WIFI_STA);
  configTzTime(UK_TIME, "pool.ntp.org");  // clock for the ticket and for message age
  startWifi();
}

void startWifi() {
  const char* ssid = useBackupWifi ? SECRET_SSID1 : SECRET_SSID;
  const char* pass = useBackupWifi ? SECRET_PASS1 : SECRET_PASS;
  Serial.print(F("WiFi: joining "));
  Serial.println(ssid);
  WiFi.disconnect();
  WiFi.begin(ssid, pass);
  lastWifiTry = millis();
}

// Call every loop: reconnects when needed and lets MQTT deliver messages
void updateConnections() {
  bool wifiUp = WiFi.status() == WL_CONNECTED;
  if (wifiUp != wifiWasUp) {
    wifiWasUp = wifiUp;
    if (wifiUp) {
      Serial.print(F("WiFi: connected, IP "));
      Serial.print(WiFi.localIP());
      Serial.print(F(", signal "));
      Serial.print(WiFi.RSSI());
      Serial.println(F(" dBm"));
    } else {
      Serial.println(F("WiFi: lost"));
    }
  }

  if (!wifiUp) {
    if (millis() - lastWifiTry > WIFI_RETRY_MS) {
      useBackupWifi = !useBackupWifi;
      startWifi();
    }
    return;
  }

  if (!mqtt.connected()) {
    if (lastMqttTry == 0 || millis() - lastMqttTry > mqttRetryMs) {
      connectMQTT();
      lastMqttTry = millis();
    }
    return;
  }
  mqtt.loop();
}

void connectMQTT() {
  Serial.print(F("MQTT: connecting as "));
  Serial.println(clientId);
  // Last will: the broker publishes "0" for us if the machine disappears
  if (mqtt.connect(clientId.c_str(), SECRET_MQTTUSER, SECRET_MQTTPASS, TOPIC_ONLINE, 1, true, "0")) {
    Serial.println(F("MQTT: connected"));
    mqttRetryMs = MQTT_RETRY_MIN_MS;
    mqtt.publish(TOPIC_ONLINE, "1", true);
    mqtt.subscribe(TOPIC_LIFTS);  // the retained lift message arrives straight away
    publishMachine(shown);
  } else {
    Serial.print(F("MQTT: failed, state "));
    Serial.print(mqtt.state());
    Serial.println(F(" (-2 = can't reach broker, 4 = wrong user/password, 5 = not allowed)"));
    mqttRetryMs = min(mqttRetryMs * 2, MQTT_RETRY_MAX_MS);
  }
}

// Store the lift faults. No drawing, sound or publishing in here.
void onLiftMessage(char* topic, byte* payload, unsigned int length) {
  JsonDocument doc;
  DeserializationError error = deserializeJson(doc, (const char*)payload, length);
  if (error) {
    Serial.print(F("lifts: bad JSON, ignored: "));
    Serial.println(error.c_str());
    return;
  }

  // A retained message can be hours old if the bridge stopped: check its time
  long sentAt = doc["t"] | 0L;
  time_t now = time(nullptr);
  bool clockSet = now > 1700000000;
  bool old = clockSet && sentAt > 0 && (long)now - sentAt > (long)(STALE_MS / 1000);
  const char* source = doc["src"] | "error";

  liftsOutCount = 0;
  for (JsonVariant id : doc["out"].as<JsonArray>()) {
    if (liftsOutCount < MAX_LIFTS_OUT) {
      strlcpy(liftsOut[liftsOutCount++], id | "", sizeof(liftsOut[0]));
    }
  }
  stationLiftOut = (doc["stn"] | 0) == 1;
  strlcpy(closureNote, doc["note"] | "", sizeof(closureNote));
  liftDataBad = old || strcmp(source, "error") == 0;
  lastLiftMs = millis();

  Serial.printf("lifts: src %s, %d near the park%s\n", source, liftsOutCount,
                old ? " (old message, not used)" : "");
}

// True while we hold a recent, good lift message
bool liftDataFresh() {
  return lastLiftMs != 0 && !liftDataBad && millis() - lastLiftMs <= STALE_MS;
}

// What the visitor should be warned about, from fresh data only
int currentAlert() {
  if (!liftDataFresh()) return ALERT_NONE;
  if (stationLiftOut) return ALERT_STATION;
  if (closureNote[0] != '\0') return ALERT_CLOSURE;
  return ALERT_NONE;
}

// A number that changes when the closure notice text changes
int closureNoteSum() {
  int sum = 0;
  for (const char* c = closureNote; *c; c++) sum += *c;
  return sum;
}

// Is this station id in the latest list of faults?
bool liftReportedOut(const char* station) {
  for (int i = 0; i < liftsOutCount; i++) {
    if (strcmp(liftsOut[i], station) == 0) {
      return true;
    }
  }
  return false;
}

// The view for the twin (retained, so the twin gets it as soon as it connects)
void publishMachine(const View& view) {
  if (!mqtt.connected() || view.venue == NOT_DRAWN) {
    return;
  }
  JsonDocument doc;
  // On the start screen the venue is empty, and the twin shows its overview
  bool start = view.venue == NO_VENUE;
  doc["venue"] = start ? "" : venues[view.venue].slug;
  doc["result"] = start ? "START" : (view.fare ? "FARE" : "FAIR");
  doc["gap"] = view.gap;
  doc["status"] = statusName(view.status);
  doc["liftOut"] = view.affected;
  char message[160];
  serializeJson(doc, message, sizeof(message));
  mqtt.publish(TOPIC_MACHINE, message, true);
}

// One message per printed ticket, so the twin can count use
void publishTicket(const View& view) {
  if (!mqtt.connected()) {
    return;
  }
  JsonDocument doc;
  doc["venue"] = venues[view.venue].slug;
  doc["result"] = view.fare ? "FARE" : "FAIR";
  doc["gap"] = view.gap;
  doc["status"] = statusName(view.status);
  time_t now = time(nullptr);
  if (now > 1700000000) {
    doc["t"] = (long)now;
  }
  char message[160];
  serializeJson(doc, message, sizeof(message));
  mqtt.publish(TOPIC_TICKET, message);
}
