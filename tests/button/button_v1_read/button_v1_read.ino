// button_v1_read.ino
// Button test v1: prints 1 when pressed, 0 when not.
// Wiring: button between GPIO 7 and GND (uses INPUT_PULLUP, no resistor).

const int BUTTON_PIN = 7;

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000);  // wait up to 3 s for the USB link
  pinMode(BUTTON_PIN, INPUT_PULLUP);   // pin reads HIGH until the button pulls it to GND
}

void loop() {
  bool pressed = !digitalRead(BUTTON_PIN);  // ! flips it so pressed = 1
  Serial.println(pressed);
  delay(100);
}
