/*
 * connections.ino
 *
 * Purpose:
 * Handles WiFi and MQTT for the FARE / FAIR machine without blocking the
 * dial, so the machine keeps working while it reconnects.
 *
 * Functionality:
 * - Joins SECRET_SSID, then tries SECRET_SSID1 (backup) every 15 s if down.
 * - Connects to the CE lab broker, subscribes to the lift topic, retries
 *   every 5 s if down.
 * - Reads the bridge's lift message (JSON) and redraws if the result changes.
 * - Publishes the machine state (retained) and each ticket for the twin.
 *
 * Notes:
 * Based on my CASA0016 mqtt_v1_hello (itself from Duncan Wilson's CASA0014
 * workshop sketch, CASA, UCL). Ported to the ESP32's WiFi.h.
 */

unsigned long lastWifiTry = 0, lastMqttTry = 0;
bool useBackupWifi = false;

void setupConnections() {
  WiFi.mode(WIFI_STA);

  // Unique id per board. Read the factory MAC from eFuse:
  // WiFi.macAddress() returns zeros until WiFi has started on the ESP32.
  uint64_t mac = ESP.getEfuseMac();
  char macStr[13];
  sprintf(macStr, "%04X%08X", (uint16_t)(mac >> 32), (uint32_t)mac);
  clientId = "FareFair_" + String(macStr);

  mqtt.setServer(MQTT_SERVER, MQTT_PORT);
  mqtt.setCallback(onMessage);
  mqtt.setBufferSize(512);
  mqtt.setKeepAlive(30);
  mqtt.setSocketTimeout(3);  // a failed connect blocks the dial for 3 s at most

  configTime(0, 0, "pool.ntp.org");  // UTC, to check how old a lift message is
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

void updateConnections() {
  if (WiFi.status() != WL_CONNECTED) {
    if (millis() - lastWifiTry > 15000) {
      useBackupWifi = !useBackupWifi;  // alternate main and backup networks
      startWifi();
    }
    return;
  }

  if (!mqtt.connected()) {
    if (millis() - lastMqttTry > 5000) {
      lastMqttTry = millis();
      connectMQTT();
    }
    return;
  }
  mqtt.loop();
}

void connectMQTT() {
  Serial.print(F("WiFi: connected, IP "));
  Serial.println(WiFi.localIP());
  Serial.print(F("MQTT: connecting as "));
  Serial.println(clientId);
  if (mqtt.connect(clientId.c_str(), SECRET_MQTTUSER, SECRET_MQTTPASS)) {
    Serial.println(F("MQTT: connected"));
    mqtt.subscribe(TOPIC_LIFTS);  // the retained message arrives straight away
    publishMachine();
  } else {
    Serial.print(F("MQTT: failed, state "));
    Serial.print(mqtt.state());
    Serial.println(F(" (-2 = can't reach broker, 4 = wrong user/password, 5 = not allowed)"));
  }
}

// Lift message from the bridge, for example:
// {"t":1796740330,"src":"tfl","out":["HUBSRA"],"n":1,"all":24,"msg":"Stratford: ..."}
void onMessage(char* topic, byte* payload, unsigned int length) {
  JsonDocument doc;
  if (deserializeJson(doc, payload, length)) {
    Serial.println(F("lifts: bad JSON, ignored"));
    return;
  }

  bool fareBefore = isFare();
  LiftStatus statusBefore = liftStatus();

  // A retained message can be hours old if the bridge stopped: check its time
  long sent = doc["t"] | 0L;
  time_t now = time(nullptr);
  bool old = now > 1000000000 && sent > 0 && now - sent > (long)(STALE_MS / 1000);
  const char* src = doc["src"] | "error";
  liftDataError = old || strcmp(src, "error") == 0;

  liftsOut[0] = '\0';
  for (JsonVariant id : doc["out"].as<JsonArray>()) {
    strlcat(liftsOut, id | "", sizeof(liftsOut));
    strlcat(liftsOut, ",", sizeof(liftsOut));
  }
  strlcpy(liftMessage, doc["msg"] | "", sizeof(liftMessage));
  lastLiftMs = millis();

  Serial.printf("lifts: src %s, out [%s]%s\n", src, liftsOut, old ? " (old, ignored)" : "");

  // Only redraw and sound when something the visitor sees has changed
  if (isFare() != fareBefore || liftStatus() != statusBefore) {
    resultSound(isFare());
    showVenue();
  }
}

// Machine state for the twin (retained, so the twin gets it on connect)
void publishMachine() {
  if (!mqtt.connected()) {
    return;
  }
  char msg[160];
  snprintf(msg, sizeof(msg), "{\"venue\":\"%s\",\"result\":\"%s\",\"gap\":%d,\"status\":\"%s\",\"liftOut\":%s}",
           venues[venue].slug, isFare() ? "FARE" : "FAIR", currentGap(),
           statusName(liftStatus()), routeAffected() ? "true" : "false");
  mqtt.publish(TOPIC_MACHINE, msg, true);
}

// One message per printed ticket, so the twin can count use
void publishTicket() {
  if (!mqtt.connected()) {
    return;
  }
  char msg[96];
  snprintf(msg, sizeof(msg), "{\"venue\":\"%s\",\"result\":\"%s\",\"gap\":%d}",
           venues[venue].slug, isFare() ? "FARE" : "FAIR", currentGap());
  mqtt.publish(TOPIC_TICKET, msg);
}
