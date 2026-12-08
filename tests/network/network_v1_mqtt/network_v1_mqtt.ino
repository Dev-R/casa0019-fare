/*
 * network_v1_mqtt.ino
 *
 * Purpose:
 * WiFi first, then MQTT with a simple "hello" before any real data.
 * Board: ESP32-S3 (N16R8). Ported from an earlier MQTT hello sketch for the
 * Arduino MKR WiFi 1010.
 * Proves: the ESP32 joins WiFi, connects to the broker, publishes, and receives its own
 * message back (round trip). Also reconnects on its own if WiFi or MQTT drops.
 *
 * Secrets: copy arduino_secrets.example.h to arduino_secrets.h in this folder and fill
 * it in (the same names as the main firmware's file). arduino_secrets.h is
 * git-ignored and must never be committed: `git status` should never list it.
 * Libraries: PubSubClient (Nick O'Leary). WiFi.h comes with the ESP32 board package.
 * WiFi/MQTT pattern adapted from Duncan Wilson's example sketch for the CASA0014
 * module (UCL CASA).
 */

#include <WiFi.h>
#include <PubSubClient.h>
#include "arduino_secrets.h"

const char* MQTT_SERVER = "mqtt.cetools.org";  // UCL CASA's MQTT broker; port 1884 needs a login
const int MQTT_PORT = 1884;
// All FARE / FAIR topics start here; the twin subscribes to everything beneath it
const char* TOPIC_BASE = "student/CASA0019/fare-fair";
const unsigned long HELLO_EVERY_MS = 5000;

WiFiClient wifiClient;
PubSubClient mqtt(wifiClient);
String clientId, topic;
unsigned long lastHello = 0, sent = 0, received = 0;

// Called when a message arrives on a topic we subscribed to
void onMessage(char* t, byte* payload, unsigned int len) {
  received++;
  Serial.print(F("<- received on "));
  Serial.print(t);
  Serial.print(F(": "));
  for (unsigned int i = 0; i < len; i++) {
    Serial.print((char)payload[i]);
  }
  Serial.println();
}

// Try one network for about 15 s
bool joinWiFi(const char* ssid, const char* pass) {
  Serial.print(F("WiFi: joining "));
  Serial.println(ssid);
  WiFi.begin(ssid, pass);
  for (int i = 0; i < 5 && WiFi.status() != WL_CONNECTED; i++) {
    delay(3000);
    Serial.print(F("."));
  }
  return WiFi.status() == WL_CONNECTED;
}

void connectWiFi() {
  if (WiFi.status() == WL_CONNECTED) {
    return;
  }
  // Main network first, then the backup (for example a phone hotspot)
  if (!joinWiFi(SECRET_SSID, SECRET_PASS)) {
    WiFi.disconnect();
    joinWiFi(SECRET_SSID1, SECRET_PASS1);
  }
  if (WiFi.status() == WL_CONNECTED) {
    Serial.print(F("\nWiFi: connected, IP "));
    Serial.print(WiFi.localIP());
    Serial.print(F(", signal "));
    Serial.print(WiFi.RSSI());
    Serial.println(F(" dBm"));
  } else {
    Serial.println(F("\nWiFi: failed, will retry"));  // device keeps running; we try again next loop
  }
}

void connectMQTT() {
  if (WiFi.status() != WL_CONNECTED || mqtt.connected()) {
    return;
  }
  Serial.print(F("MQTT: connecting to "));
  Serial.print(MQTT_SERVER);
  Serial.print(F(" as "));
  Serial.println(clientId);
  if (mqtt.connect(clientId.c_str(), SECRET_MQTTUSER, SECRET_MQTTPASS)) {
    Serial.println(F("MQTT: connected"));
    mqtt.subscribe(topic.c_str());  // listen to our own topic: proves the round trip
  } else {
    Serial.print(F("MQTT: failed, state "));
    Serial.print(mqtt.state());
    Serial.println(F(" (-2 = can't reach broker, 4 = wrong user/password, 5 = not allowed)"));
    delay(5000);
  }
}

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 5000) {
  }
  WiFi.mode(WIFI_STA);

  // Unique id per board (the broker drops a client whose id is already
  // connected). Read the factory MAC from eFuse:
  // WiFi.macAddress() returns zeros until WiFi has started on the ESP32.
  uint64_t mac = ESP.getEfuseMac();
  char macStr[13];
  sprintf(macStr, "%04X%08X", (uint16_t)(mac >> 32), (uint32_t)mac);
  clientId = "FareFair_" + String(macStr);
  topic = String(TOPIC_BASE) + "/hello";

  mqtt.setServer(MQTT_SERVER, MQTT_PORT);
  mqtt.setCallback(onMessage);
  Serial.println(F("MQTT hello test start"));
  Serial.print(F("Topic: "));
  Serial.println(topic);
}

void loop() {
  connectWiFi();
  connectMQTT();
  mqtt.loop();  // keeps the connection alive, delivers messages

  if (mqtt.connected() && millis() - lastHello > HELLO_EVERY_MS) {
    lastHello = millis();
    sent++;
    String msg = "hello " + String(sent) + " from " + clientId;
    bool ok = mqtt.publish(topic.c_str(), msg.c_str());
    Serial.print(F("-> sent "));
    Serial.print(msg);
    Serial.println(ok ? F("") : F("  (publish FAILED)"));
    Serial.print(F("   sent "));
    Serial.print(sent);
    Serial.print(F(", received back "));
    Serial.println(received);
  }
}
