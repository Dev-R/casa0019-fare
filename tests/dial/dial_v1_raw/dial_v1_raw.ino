// dial_v1_raw.ino
// Dial test v1: prints the raw A and B signals of the rotary encoder (EC11).
// Turning one click should step A/B through 11 -> 01 -> 00 -> 10 (or reverse).
// Wiring: encoder A to GPIO 10, middle pin (C) to GND, encoder B to GPIO 17.
// No 3V3 needed: INPUT_PULLUP holds each pin at 1, the encoder pulls it to 0.

const int PIN_A = 4;
const int PIN_B = 5;
int lastA = -1, lastB = -1;  // -1 forces a print on the first loop

void setup() {
  Serial.begin(115200);
  while (!Serial && millis() < 3000);  // wait up to 3 s for the USB link
  pinMode(PIN_A, INPUT_PULLUP);
  pinMode(PIN_B, INPUT_PULLUP);
  Serial.println("A B");
}

void loop() {
  int a = digitalRead(PIN_A);
  int b = digitalRead(PIN_B);
  if (a != lastA || b != lastB) {  // print only when something changes
    Serial.print(a);
    Serial.print(" ");
    Serial.println(b);
    lastA = a;
    lastB = b;
  }
}
