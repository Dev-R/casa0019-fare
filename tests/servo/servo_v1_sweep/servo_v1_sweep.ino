// servo_v1_sweep.ino
// Servo test v1: steps the servo 0 -> 180 -> 0 degrees in 30-degree steps.
// Needs the ESP32Servo library (Library Manager: "ESP32Servo" by Kevin Harrington).
// Wiring: white/orange (signal) to GPIO 16, red to a separate 5 V supply,
// black/brown to that supply's ground and to an ESP32 GND. Not the board's
// 5V pin: it is not powered from USB (see tests/README.md).
// The signal is 3.3 V, which the servo accepts; only its power comes from 5 V.

#include <ESP32Servo.h>

const int SERVO_PIN = 16;
Servo needle;

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000);
  needle.setPeriodHertz(50);              // standard servos expect a 50 Hz pulse
  needle.attach(SERVO_PIN, 500, 2400);    // pulse width in µs for 0 and 180 degrees
  Serial.println("servo test");
}

void loop() {
  for (int angle = 0; angle <= 180; angle += 30) {
    needle.write(angle);
    Serial.println(angle);
    delay(700);  // give the servo time to arrive before the next step
  }
  for (int angle = 150; angle >= 30; angle -= 30) {
    needle.write(angle);
    Serial.println(angle);
    delay(700); 
  }
}
