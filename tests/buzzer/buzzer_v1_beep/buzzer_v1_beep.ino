// buzzer_v1_beep.ino
// Buzzer test v1: beeps once a second at 1 kHz.
// Wiring (3-pin module): S/I/O to GPIO 15, VCC to 3V3, GND to GND.
// Wiring (2-pin bare buzzer): + to GPIO 15, - to GND.

const int BUZZER_PIN = 15;

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000);
  Serial.println("buzzer test");
}

void loop() {
  Serial.println("beep");
  tone(BUZZER_PIN, 1000, 200);  // 1000 Hz for 200 ms, then it stops by itself
  delay(1000);
}
